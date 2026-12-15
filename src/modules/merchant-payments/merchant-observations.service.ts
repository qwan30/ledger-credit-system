import { createHmac, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import type { MerchantObservationSource, MerchantPaymentCommandStatus } from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import { parseSchema } from "@/common/http/parse-schema";
import { hashRequestPayload } from "@/common/idempotency/hash-request";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import { LedgerService } from "@/modules/ledger/ledger.service";
import { PaymentDispatchService } from "@/modules/payment-dispatch/payment-dispatch.service";
import {
  SYNTHETIC_RAIL_PROVIDER,
  syntheticRailResultSchema,
  type SyntheticRailResult
} from "@/modules/payment-dispatch/synthetic-rail.protocol";
import { expectedCommandPostings, postMerchantJournal } from "./merchant-accounting";
import { lockMerchantOrder } from "./merchant-payments.service";

@Injectable()
export class MerchantObservationsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MerchantObservationsService.name);
  private timer?: NodeJS.Timeout;
  private activeDrain: Promise<void> | undefined;
  private inboxCursor: { id: string; receivedAt: Date } | undefined;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(PaymentDispatchService) private readonly dispatch: PaymentDispatchService
  ) {}

  async receiveCallback(input: unknown, signature: string | string[] | undefined) {
    if (this.config.nodeEnv === "production" || !this.config.paymentRailSimulatorUrl) {
      throw new AppException(404, "merchant_rail_unavailable", "The synthetic merchant rail is unavailable.");
    }
    if (typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) this.invalidSignature();
    const event = parseSchema(syntheticRailResultSchema, input);
    const expected = createHmac("sha256", this.config.externalRailCallbackSecret).update(JSON.stringify(event)).digest();
    if (!timingSafeEqual(Buffer.from(signature, "hex"), expected)) this.invalidSignature();
    const result = await this.receive(event, "CALLBACK");
    return { observationId: result.id, disposition: result.disposition };
  }

  async receive(event: SyntheticRailResult, source: MerchantObservationSource) {
    const stored = await this.persist(event, source);
    if (stored.conflict) {
      throw new AppException(409, "merchant_provider_event_conflict", "The provider event conflicts with a stored observation.");
    }
    return this.apply(stored.id);
  }

  onApplicationBootstrap(): void {
    if (!this.config.paymentRailSimulatorUrl || this.config.nodeEnv === "production") return;
    this.timer = setInterval(() => { void this.drain(); }, 1_000).unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.activeDrain;
  }

  private invalidSignature(): never {
    throw new AppException(401, "invalid_merchant_callback_signature", "The merchant callback signature is invalid.");
  }

  private async persist(event: SyntheticRailResult, source: MerchantObservationSource) {
    const provider = SYNTHETIC_RAIL_PROVIDER;
    const payloadHash = hashRequestPayload(event);
    return this.prisma.$transaction(async (tx) => {
      const command = await tx.merchantPaymentCommand.findUnique({
        where: { reference: event.reference }, include: { order: true }
      });
      if (!command || command.provider !== provider) {
        throw new AppException(404, "merchant_reference_not_found", "The merchant command reference was not found.");
      }
      await tx.merchantPaymentObservation.createMany({
        data: {
          commandId: command.id,
          provider,
          eventId: event.eventId,
          status: event.status,
          payload: event,
          payloadHash,
          source,
          currency: event.currency,
          amountMinor: BigInt(event.amountMinor),
          feeMinor: BigInt(event.feeMinor),
          effectiveAt: new Date(event.effectiveAt)
        },
        skipDuplicates: true
      });
      const stored = await tx.merchantPaymentObservation.findUniqueOrThrow({
        where: { provider_eventId: { provider, eventId: event.eventId } }
      });
      if (stored.commandId !== command.id || stored.payloadHash !== payloadHash) {
        const inserted = await tx.merchantPaymentObservationConflict.createMany({
          data: {
            observationId: stored.id,
            reportedReference: event.reference,
            payloadHash,
            payload: event
          },
          skipDuplicates: true
        });
        if (inserted.count > 0) {
          await this.audit.recordInTransaction(tx, { correlationId: command.order.correlationId }, {
            actionType: "merchant.provider_event_conflict",
            resourceType: "merchant_payment_order",
            resourceId: command.orderId,
            metadata: { commandId: command.id, source, eventId: event.eventId, observationId: stored.id }
          });
        }
        return { conflict: true, id: stored.id };
      }
      return { conflict: false, id: stored.id };
    });
  }

  private apply(observationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.merchantPaymentObservation.findUniqueOrThrow({
        where: { id: observationId }, select: { command: { select: { orderId: true } } }
      });
      await lockMerchantOrder(tx, initial.command.orderId);
      const observation = await tx.merchantPaymentObservation.findUniqueOrThrow({
        where: { id: observationId },
        include: { command: { include: { order: true } } }
      });
      const command = observation.command;
      if (observation.processedAt) {
        return { id: observation.id, status: command.status, disposition: observation.disposition };
      }
      const status = observation.status;
      const currentTerminal = isMerchantTerminal(command.status);
      const matchingMoney = observation.currency === command.currency &&
        observation.amountMinor === command.amountMinor && observation.feeMinor === command.providerFeeMinor;
      const outcomeConflict = currentTerminal && isMerchantTerminal(status) && status !== command.status;
      const disposition = !matchingMoney || outcomeConflict ? "CONFLICT"
        : currentTerminal || status === command.status ? "STALE" : "APPLIED";

      let appliedStatus = command.status;
      if (disposition === "APPLIED") {
        appliedStatus = status;
        const journalEntryId = status === "SETTLED" ? await postMerchantJournal(tx, this.ledger, {
          merchantActorId: command.order.merchantActorId,
          currency: command.currency,
          effectiveAt: observation.effectiveAt,
          sourceOperationType: command.kind,
          correlationId: command.order.correlationId,
          effectKey: "merchant-command:" + command.id,
          rules: expectedCommandPostings(command)
        }) : undefined;
        await tx.merchantPaymentCommand.update({
          where: { id: command.id },
          data: { status, ...(isMerchantTerminal(status) ? { providerEffectiveAt: observation.effectiveAt } : {}),
            ...(journalEntryId ? { journalEntryId } : {}) }
        });
        if (isMerchantTerminal(status)) {
          await this.dispatch.recordFinalEvidence(tx, command.id, command.kind);
        } else if (status === "ACKNOWLEDGED") {
          await this.dispatch.recordAcknowledgement(tx, command.id, command.kind);
        }
        if (command.kind === "MERCHANT_CAPTURE" && isMerchantTerminal(status)) {
          await tx.merchantPaymentOrder.update({
            where: { id: command.orderId },
            data: { status: status === "SETTLED" ? "CAPTURED" : "FAILED" }
          });
        }
      }
      await tx.merchantPaymentObservation.update({
        where: { id: observation.id },
        data: { disposition, processedAt: new Date() }
      });
      await this.audit.recordInTransaction(tx, {
        correlationId: command.order.correlationId,
        actor: { actorId: "external-rail:" + command.provider, actorType: "SYSTEM", roles: [] }
      }, {
        actionType: "merchant.provider_observation_" + disposition.toLowerCase(),
        resourceType: "merchant_payment_order",
        resourceId: command.orderId,
        metadata: { commandId: command.id, observationId, eventId: observation.eventId, status, appliedStatus }
      });
      return { id: observation.id, status: appliedStatus, disposition };
    });
  }

  private drain(): Promise<void> {
    this.activeDrain ??= this.recoverPending().catch((error: unknown) => {
      this.logger.error({
        message: "Merchant observation recovery failed",
        errorType: error instanceof Error ? error.name : typeof error
      });
    }).finally(() => { this.activeDrain = undefined; });
    return this.activeDrain;
  }

  private async recoverPending(): Promise<void> {
    const cursor = this.inboxCursor;
    const observations = await this.prisma.merchantPaymentObservation.findMany({
      where: {
        processedAt: null,
        ...(cursor ? { OR: [
          { receivedAt: { gt: cursor.receivedAt } },
          { receivedAt: cursor.receivedAt, id: { gt: cursor.id } }
        ] } : {})
      },
      select: { id: true, receivedAt: true },
      orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
      take: 32
    });
    this.inboxCursor = observations.length === 32 ? observations.at(-1) : undefined;
    const applied = await Promise.allSettled(observations.map(({ id }) => this.apply(id)));
    const failures = applied.filter(({ status }) => status === "rejected").length;
    if (failures > 0) this.logger.warn({ message: "Merchant observations waiting for application", failures });
  }
}

export function isMerchantTerminal(status: MerchantPaymentCommandStatus): status is "SETTLED" | "REJECTED" {
  return status === "SETTLED" || status === "REJECTED";
}
