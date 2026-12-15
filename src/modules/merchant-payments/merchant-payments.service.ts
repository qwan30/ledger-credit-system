import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type {
  MerchantPaymentCommand,
  MerchantPaymentCommandKind,
  MerchantPaymentOrder,
  Prisma
} from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { hashRequestPayload } from "@/common/idempotency/hash-request";
import { IdempotencyService } from "@/common/idempotency/idempotency.service";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import { LedgerService } from "@/modules/ledger/ledger.service";
import { PaymentDispatchService } from "@/modules/payment-dispatch/payment-dispatch.service";
import { SYNTHETIC_RAIL_PROVIDER } from "@/modules/payment-dispatch/synthetic-rail.protocol";
import { calculateSyntheticCaptureFee, expectedReceiptPostings, postMerchantJournal } from "./merchant-accounting";
import { hasCurrentCaptureMatch } from "./merchant-payout-evidence";
import {
  merchantIdempotencyKeySchema,
  type MerchantOrderInput,
  type MerchantRefundInput
} from "./merchant-payments.schemas";

const orderCommands = {
  commands: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { settlementReceipt: true } }
} satisfies Prisma.MerchantPaymentOrderInclude;
type OrderWithCommands = Prisma.MerchantPaymentOrderGetPayload<{ include: typeof orderCommands }>;

interface WriteResult {
  statusCode: number;
  body: unknown;
}

interface ReceiptInput {
  captureCommandId: string;
  statementRowId: string;
  statementRowIds?: string[];
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  effectiveAt: Date;
}

export function lockMerchantOrder(tx: Prisma.TransactionClient, orderId: string) {
  return tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM merchant_payment_order WHERE id = ${orderId}::uuid FOR NO KEY UPDATE
  `;
}

function presentCommand(command: MerchantPaymentCommand) {
  return {
    id: command.id,
    kind: command.kind,
    reference: command.reference,
    status: command.status,
    amountMinor: command.amountMinor.toString(),
    currency: command.currency,
    providerFeeMinor: command.providerFeeMinor.toString()
  };
}

@Injectable()
export class MerchantPaymentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(PaymentDispatchService) private readonly dispatch: PaymentDispatchService
  ) {}

  createOrder(input: MerchantOrderInput, context: RequestContext): Promise<WriteResult> {
    return this.write("merchant.capture", input, context, async (tx, merchantActorId) => {
      if (!this.config.supportedCurrencies.includes(input.currency)) {
        throw new AppException(422, "currency_not_supported", "The requested currency is not supported.");
      }
      this.assertSyntheticAvailable();
      const order = await tx.merchantPaymentOrder.create({
        data: {
          currency: input.currency,
          amountMinor: BigInt(input.amountMinor),
          merchantActorId,
          correlationId: context.correlationId
        }
      });
      const command = await this.enqueue(tx, order, "MERCHANT_CAPTURE", order.amountMinor, context);
      return { orderId: order.id, status: order.status, command: presentCommand(command) };
    });
  }

  async getOrder(orderId: string, context: RequestContext) {
    const order = await this.loadOwned(this.prisma, orderId, this.assertMerchant(context));
    const refunds = order.commands.filter((command) => command.kind === "MERCHANT_REFUND" && command.status === "SETTLED");
    return {
      orderId: order.id,
      status: order.status,
      currency: order.currency,
      amountMinor: order.amountMinor.toString(),
      refundedMinor: refunds.reduce((total, command) => total + command.amountMinor, 0n).toString(),
      commands: order.commands.map((command) => ({
        ...presentCommand(command),
        receipt: command.settlementReceipt ? {
          id: command.settlementReceipt.id,
          grossMinor: command.settlementReceipt.grossMinor.toString(),
          feeMinor: command.settlementReceipt.feeMinor.toString(),
          netMinor: command.settlementReceipt.netMinor.toString(),
          effectiveAt: command.settlementReceipt.effectiveAt.toISOString()
        } : null
      }))
    };
  }

  refund(orderId: string, input: MerchantRefundInput, context: RequestContext): Promise<WriteResult> {
    return this.write("merchant.refund", { orderId, ...input }, context, async (tx, owner) => {
      this.assertSyntheticAvailable();
      await lockMerchantOrder(tx, orderId);
      const order = await this.loadOwned(tx, orderId, owner);
      const capture = this.captured(order);
      const payout = this.activePayout(order);
      if (payout && payout.status !== "SETTLED") {
        throw new AppException(409, "payout_pending", "Wait for the active payout before requesting a refund.");
      }
      const refundAmount = BigInt(input.amountMinor);
      if (this.activeRefundTotal(order) + refundAmount > capture.amountMinor) {
        throw new AppException(409, "refund_exceeds_capture", "The refund exceeds the unreserved capture amount.");
      }
      const command = await this.enqueue(tx, order, "MERCHANT_REFUND", refundAmount, context, payout?.status === "SETTLED");
      return { orderId, status: order.status, command: presentCommand(command) };
    });
  }

  payout(orderId: string, context: RequestContext): Promise<WriteResult> {
    return this.write("merchant.payout", { orderId }, context, async (tx, owner) => {
      this.assertSyntheticAvailable();
      await lockMerchantOrder(tx, orderId);
      const order = await this.loadOwned(tx, orderId, owner);
      const capture = this.captured(order);
      if (!capture.settlementReceipt || !await hasCurrentCaptureMatch(tx, capture.id)) {
        throw new AppException(409, "capture_not_reconciled", "A current statement match is required before payout.");
      }
      if (this.activePayout(order)) {
        throw new AppException(409, "payout_exists", "The order already has an active or completed payout.");
      }
      if (order.commands.some(({ kind, status }) => kind === "MERCHANT_REFUND" &&
        (status === "PENDING" || status === "ACKNOWLEDGED"))) {
        throw new AppException(409, "refund_pending", "Resolve pending refunds before requesting payout.");
      }
      const available = capture.amountMinor - this.activeRefundTotal(order);
      if (available <= 0n) {
        throw new AppException(409, "no_merchant_payable", "The order has no remaining merchant payable.");
      }
      const command = await this.enqueue(tx, order, "MERCHANT_PAYOUT", available, context);
      return { orderId, status: order.status, command: presentCommand(command) };
    });
  }

  async recordMerchantSettlementReceipt(tx: Prisma.TransactionClient, input: ReceiptInput): Promise<"RECORDED" | "VERIFIED" | "CONFLICT"> {
    const command = await tx.merchantPaymentCommand.findUnique({ where: { id: input.captureCommandId } });
    if (!command) return "CONFLICT";
    await lockMerchantOrder(tx, command.orderId);
    const capture = await tx.merchantPaymentCommand.findUniqueOrThrow({
      where: { id: input.captureCommandId },
      include: { settlementReceipt: true, order: true }
    });
    if (capture.kind !== "MERCHANT_CAPTURE" || capture.status !== "SETTLED" ||
      !capture.providerEffectiveAt || input.effectiveAt < capture.providerEffectiveAt ||
      capture.amountMinor !== input.grossMinor || capture.providerFeeMinor !== input.feeMinor ||
      input.grossMinor - input.feeMinor !== input.netMinor ||
      input.netMinor <= 0n) {
      return "CONFLICT";
    }
    const receipt = capture.settlementReceipt;
    if (receipt) {
      return receipt.grossMinor === input.grossMinor && receipt.feeMinor === input.feeMinor &&
        receipt.netMinor === input.netMinor && receipt.effectiveAt.getTime() === input.effectiveAt.getTime()
        ? "VERIFIED" : "CONFLICT";
    }
    const journalEntryId = await postMerchantJournal(tx, this.ledger, {
      merchantActorId: capture.order.merchantActorId,
      currency: capture.currency,
      effectiveAt: input.effectiveAt,
      sourceOperationType: "MERCHANT_SETTLEMENT_RECEIPT",
      correlationId: capture.order.correlationId,
      effectKey: "merchant-settlement:" + capture.id,
      rules: expectedReceiptPostings(input.grossMinor, input.feeMinor, input.netMinor)
    });
    const recorded = await tx.merchantSettlementReceipt.create({
      data: { ...input, statementRowIds: [...new Set([input.statementRowId, ...(input.statementRowIds ?? [])])], journalEntryId }
    });
    await this.audit.recordInTransaction(tx, { correlationId: capture.order.correlationId }, {
      actionType: "merchant.settlement_receipt_recorded",
      resourceType: "merchant_payment_order",
      resourceId: capture.orderId,
      metadata: { receiptId: recorded.id, captureCommandId: capture.id, journalEntryId, statementRowId: input.statementRowId }
    });
    return "RECORDED";
  }

  private assertSyntheticAvailable(): void {
    if (this.config.nodeEnv === "production" || !this.config.paymentRailSimulatorUrl ||
      !this.config.paymentRailSimulatorToken) {
      throw new AppException(503, "merchant_rail_unavailable", "The synthetic merchant rail is unavailable.");
    }
  }

  private assertMerchant(context: RequestContext): string {
    if (!context.actor) throw new AppException(401, "unauthenticated", "Authentication is required.");
    if (context.actor.actorType !== "CUSTOMER" || !context.actor.roles.includes("CUSTOMER")) {
      throw new AppException(403, "forbidden", "Merchant payment access requires a customer identity.");
    }
    return context.actor.actorId;
  }

  private async write(
    operation: string,
    payload: unknown,
    context: RequestContext,
    apply: (tx: Prisma.TransactionClient, actorId: string) => Promise<{ orderId: string }>
  ): Promise<WriteResult> {
    const actorId = this.assertMerchant(context);
    const header = merchantIdempotencyKeySchema.safeParse(context.idempotencyKey);
    if (!header.success) throw new AppException(422, "invalid_idempotency_key", "A valid Idempotency-Key is required.");
    const key = hashRequestPayload([actorId, header.data]);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${operation + ":" + key}, 0))`;
      const begin = await this.idempotency.begin(tx, operation, key, hashRequestPayload(payload));
      if (begin.replay) return begin.replay;
      if (!begin.recordId) throw new Error("Missing merchant idempotency record.");
      const result = await apply(tx, actorId);
      const body = { data: result };
      await this.idempotency.complete(tx, begin.recordId, 202, body, "merchant_payment_order", result.orderId);
      return { statusCode: 202, body };
    });
  }

  private async loadOwned(tx: Prisma.TransactionClient, orderId: string, merchantActorId: string): Promise<OrderWithCommands> {
    const order = await tx.merchantPaymentOrder.findFirst({ where: { id: orderId, merchantActorId }, include: orderCommands });
    if (!order) throw new AppException(404, "merchant_order_not_found", "Merchant payment order was not found.");
    return order;
  }

  private captured(order: OrderWithCommands) {
    const capture = order.commands.find(({ kind, status }) => kind === "MERCHANT_CAPTURE" && status === "SETTLED");
    if (!capture) throw new AppException(409, "order_not_captured", "The merchant payment has not been captured.");
    return capture;
  }

  private activePayout(order: OrderWithCommands) {
    return order.commands.find(({ kind, status }) => kind === "MERCHANT_PAYOUT" && status !== "REJECTED");
  }

  private activeRefundTotal(order: OrderWithCommands): bigint {
    return order.commands.reduce((sum, command) =>
      command.kind === "MERCHANT_REFUND" && command.status !== "REJECTED" ? sum + command.amountMinor : sum, 0n);
  }

  private async enqueue(
    tx: Prisma.TransactionClient, order: MerchantPaymentOrder, kind: MerchantPaymentCommandKind,
    amountMinor: bigint, context: RequestContext, refundAfterPayout = false
  ) {
    const id = randomUUID();
    const reference = kind.toLowerCase() + "-" + id;
    const provider = SYNTHETIC_RAIL_PROVIDER;
    const contractVersion = this.config.paymentRailSimulatorContract;
    const providerFeeMinor = kind === "MERCHANT_CAPTURE" ? calculateSyntheticCaptureFee(amountMinor) : 0n;
    const command = await tx.merchantPaymentCommand.create({
      data: {
        id, orderId: order.id, kind, provider, reference, contractVersion, amountMinor,
        currency: order.currency, providerFeeMinor, refundAfterPayout
      }
    });
    await this.dispatch.enqueue(tx, { intentId: id, kind, provider, reference, contractVersion });
    await this.audit.recordInTransaction(tx, context, {
      actionType: "merchant.command_queued",
      resourceType: "merchant_payment_order",
      resourceId: order.id,
      metadata: { commandId: id, kind, reference, amountMinor: amountMinor.toString(), currency: order.currency }
    });
    return command;
  }
}
