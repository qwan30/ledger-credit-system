import { createHmac, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma, type ExternalTransferEvent, type PaymentDispatch } from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { assertAuthenticated } from "@/common/auth/authorization";
import { hashRequestPayload } from "@/common/idempotency/hash-request";
import { IdempotencyService } from "@/common/idempotency/idempotency.service";
import { Money } from "@/common/money/money";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import { PaymentDispatchService, type DispatchOutcome } from "@/modules/payment-dispatch/payment-dispatch.service";
import { SYNTHETIC_RAIL_PROVIDER, syntheticRailResultSchema } from "@/modules/payment-dispatch/synthetic-rail.protocol";
import type { ExternalRailAdapter, ExternalRailTransfer, NormalizedExternalRailEvent } from "@/modules/transfers/external-rail.adapter";
import { ExternalRailRegistry } from "@/modules/transfers/external-rail.registry";
import { LedgerService } from "@/modules/ledger/ledger.service";
import { mapTransferResponse } from "@/modules/transfers/transfer-response.mapper";

const transferWithSourceLedger = {
  sourceAccount: { include: { ledgerAccount: true } }
} satisfies Prisma.TransferRequestInclude;

type TransferWithSourceLedger = Prisma.TransferRequestGetPayload<{ include: typeof transferWithSourceLedger }>;
type ObservationSource = "SUBMIT" | "QUERY" | "IPN";
type StagedObservation = { id: string; conflict: boolean };

@Injectable()
export class ExternalRailService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ExternalRailService.name);
  private inboxTimer?: NodeJS.Timeout;
  private replaying: Promise<void> | undefined;
  private inboxCursor: { id: string; createdAt: Date } | undefined;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LedgerService) private readonly ledgerService: LedgerService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(PaymentDispatchService) private readonly dispatch: PaymentDispatchService,
    @Inject(ExternalRailRegistry) private readonly externalRailRegistry: ExternalRailRegistry,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService
  ) {}

  onModuleInit(): void {
    this.dispatch.register("TRANSFER", {
      retryWindowMs: (dispatch) => this.externalRailRegistry.get(dispatch.provider).retryWindowMs?.(dispatch.contractVersion) ?? 0,
      submit: (dispatch) => this.submit(dispatch),
      query: (dispatch) => this.query(dispatch)
    });
  }

  onApplicationBootstrap(): void {
    this.inboxTimer = setInterval(() => {
      this.replaying ??= this.replayInbox().catch((error: unknown) => {
        this.logger.error({ message: "Transfer inbox scan failed", errorType: error instanceof Error ? error.name : typeof error });
      }).finally(() => { this.replaying = undefined; });
    }, 1_000).unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.inboxTimer) clearInterval(this.inboxTimer);
    await this.replaying;
  }

  assertCallbackSecret(secret: string | string[] | undefined): void {
    if (typeof secret !== "string") {
      throw new AppException(401, "invalid_external_rail_secret", "External rail callback secret is invalid.");
    }

    const providedBuffer = Buffer.from(secret, "utf8");
    const expectedBuffer = Buffer.from(this.config.externalRailCallbackSecret, "utf8");

    if (
      providedBuffer.byteLength !== expectedBuffer.byteLength ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      throw new AppException(401, "invalid_external_rail_secret", "External rail callback secret is invalid.");
    }
  }

  authenticateCallback(provider: string, headers: { secret: unknown; signature: unknown }, payload: unknown): void {
    if (provider !== SYNTHETIC_RAIL_PROVIDER) {
      this.assertCallbackSecret(typeof headers.secret === "string" ? headers.secret : undefined);
      return;
    }
    const parsed = syntheticRailResultSchema.safeParse(payload);
    if (!parsed.success) throw new AppException(422, "invalid_provider_event", "Provider event did not match the rail schema.");
    const signature = headers.signature;
    const expected = createHmac("sha256", this.config.externalRailCallbackSecret)
      .update(JSON.stringify(parsed.data)).digest();
    if (typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature) ||
        !timingSafeEqual(Buffer.from(signature, "hex"), expected)) {
      throw new AppException(401, "invalid_provider_signature", "External rail callback signature is invalid.");
    }
  }

  async ingestProviderEvent(provider: string, payload: unknown) {
    const adapter = this.externalRailRegistry.get(provider);
    const normalizedEvent = await adapter.normalizeInboundEvent(payload);
    return this.ingestNormalizedEvent(normalizedEvent, "IPN", adapter.contractVersion ?? "local-v1");
  }

  async getExternalEvents(transferRequestId: string) {
    const events = await this.prisma.externalTransferEvent.findMany({
      where: {
        transferRequestId
      },
      orderBy: [
        {
          createdAt: "asc"
        }
      ]
    });

    return events.map((event) => ({
      provider: event.provider,
      providerEventId: event.providerEventId,
      eventType: event.eventType,
      payload: event.payload,
      source: event.source,
      applicationResult: event.applicationResult,
      contractVersion: event.contractVersion,
      amountMinor: event.amountMinor?.toString(),
      currency: event.currency,
      effectiveAt: event.effectiveAt?.toISOString(),
      processedAt: event.processedAt?.toISOString(),
      createdAt: event.createdAt.toISOString()
    }));
  }

  async reconcileTransfer(transferRequestId: string, context: RequestContext) {
    const transfer = await this.loadTransferOrThrow(transferRequestId);
    const adapter = this.externalRailRegistry.get(transfer.externalRailProvider);
    const normalizedEvent = await this.lookup(transfer, adapter);

    if (normalizedEvent) {
      const dispatch = await this.prisma.paymentDispatch.findUnique({
        where: { intentId_kind: { intentId: transferRequestId, kind: "TRANSFER" } }
      });
      await this.ingestNormalizedEvent(normalizedEvent, "QUERY", dispatch?.contractVersion ?? adapter.contractVersion ?? "local-v1");
    }

    await this.auditService.record(context, {
      actionType: "transfer.reconciled",
      resourceType: "transfer_request",
      resourceId: transferRequestId,
      metadata: {
        provider: transfer.externalRailProvider
      }
    });

    const updated = await this.loadTransferOrThrow(transferRequestId);
    return mapTransferResponse(updated, this.config.externalRailDefaultProvider);
  }

  async redriveTransfer(transferRequestId: string, context: RequestContext) {
    assertAuthenticated(context);
    const { idempotencyKey } = context;
    if (!idempotencyKey || idempotencyKey.length > 128) {
      throw new AppException(400, "missing_idempotency_key", "A bounded Idempotency-Key header is required.");
    }
    const operation = `transfer.redrive:${context.actor.actorType}:${context.actor.actorId}`;
    return this.prisma.$transaction(async (tx) => {
      await this.idempotency.lock(tx, operation, idempotencyKey);
      const reservation = await this.idempotency.begin(tx, operation, idempotencyKey, hashRequestPayload(transferRequestId));
      if (reservation.replay) return reservation.replay.body;
      await tx.$queryRaw`SELECT id FROM transfer_request WHERE id = ${transferRequestId}::uuid FOR NO KEY UPDATE`;
      const transfer = await tx.transferRequest.findUnique({ where: { id: transferRequestId } });
      if (!transfer || transfer.status !== "PENDING_EXTERNAL" || !transfer.externalReference) {
        throw new AppException(409, "transfer_not_redriveable", "Only external transfers with a pending outcome can be redriven.");
      }
      const provider = transfer.externalRailProvider ?? this.config.externalRailDefaultProvider;
      await this.dispatch.holdUnverified(tx, {
        intentId: transferRequestId, kind: "TRANSFER", provider, reference: transfer.externalReference,
        contractVersion: "legacy-unknown"
      }, "HISTORICAL_SUBMISSION_UNCERTAIN");
      await this.dispatch.redrive(tx, { intentId: transferRequestId, kind: "TRANSFER" });
      const result = { transferRequestId, accepted: true };
      await this.auditService.recordInTransaction(tx, context, {
        actionType: "transfer.redriven",
        resourceType: "transfer_request",
        resourceId: transferRequestId,
        metadata: { provider }
      });
      await this.idempotency.complete(tx, reservation.recordId!, 202, result, "transfer_request", transferRequestId);
      return result;
    });
  }

  private async submit(dispatch: PaymentDispatch): Promise<DispatchOutcome> {
    const transfer = await this.loadTransferOrThrow(dispatch.intentId);
    if (transfer.status !== "PENDING_EXTERNAL") return "FINAL";
    const adapter = this.externalRailRegistry.get(dispatch.provider);
    const acceptUntil = dispatch.firstSendAt ? new Date(dispatch.firstSendAt.getTime() +
      (adapter.retryWindowMs?.(dispatch.contractVersion) || 120_000)) : undefined;
    const events = await adapter.submitTransfer(this.mapTransferForAdapter(transfer, acceptUntil));

    let outcome: DispatchOutcome = "UNKNOWN";
    for (const event of events) {
      const applied = await this.ingestNormalizedEvent(event, "SUBMIT", dispatch.contractVersion);
      if (applied.status !== "PENDING_EXTERNAL") return "FINAL";
      if (this.inconsistentMoney(transfer, event)) return "REVIEW";
      if (event.eventType === "ACKNOWLEDGED") outcome = "ACKNOWLEDGED";
    }
    return outcome;
  }

  private async query(dispatch: PaymentDispatch): Promise<DispatchOutcome> {
    const transfer = await this.loadTransferOrThrow(dispatch.intentId);
    if (transfer.status !== "PENDING_EXTERNAL") return "FINAL";
    const adapter = this.externalRailRegistry.get(dispatch.provider);
    const event = await this.lookup(transfer, adapter);
    if (!event) return "UNKNOWN";
    const applied = await this.ingestNormalizedEvent(event, "QUERY", dispatch.contractVersion);
    if (applied.status !== "PENDING_EXTERNAL") return "FINAL";
    if (this.inconsistentMoney(transfer, event)) return "REVIEW";
    return event.eventType === "ACKNOWLEDGED" ? "ACKNOWLEDGED" : "UNKNOWN";
  }

  private inconsistentMoney(transfer: TransferWithSourceLedger, event: NormalizedExternalRailEvent): boolean {
    return (event.amountMinor !== undefined && event.amountMinor !== transfer.amountMinor) ||
      (event.currency !== undefined && event.currency !== transfer.currency);
  }

  private async lookup(transfer: Awaited<ReturnType<ExternalRailService["loadTransferOrThrow"]>>, adapter: ExternalRailAdapter) {
    if (!adapter.hasAuthoritativeLookup) {
      const acknowledgement = await this.prisma.externalTransferEvent.findFirst({
        where: { transferRequestId: transfer.id, provider: adapter.provider, eventType: "ACKNOWLEDGED" },
        select: { id: true }
      });
      if (!acknowledgement) return null;
    }
    return adapter.reconcileTransfer(this.mapTransferForAdapter(transfer));
  }

  private async ingestNormalizedEvent(event: NormalizedExternalRailEvent, source: ObservationSource, contractVersion: string) {
    const staged = await this.stageObservation(event, source, contractVersion);
    if (staged.conflict) throw new AppException(409, "external_event_conflict", "Provider evidence conflicts with an existing observation.");
    return this.applyObservation(staged.id);
  }

  async stageObservation(event: NormalizedExternalRailEvent, source: ObservationSource, contractVersion: string): Promise<StagedObservation> {
    return this.prisma.$transaction(async (tx) => {
      const transfers = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM transfer_request
        WHERE "transferType" = 'INTERBANK'
          AND COALESCE("externalRailProvider", ${this.config.externalRailDefaultProvider}) = ${event.provider}
          ${event.transferRequestId ? Prisma.sql`AND id = ${event.transferRequestId}::uuid` : Prisma.empty}
          ${event.externalReference ? Prisma.sql`AND "externalReference" = ${event.externalReference}` : Prisma.empty}
        ORDER BY id
        LIMIT 2
      `;

      const [match] = transfers;
      if (!match || transfers.length !== 1) {
        throw new AppException(404, "transfer_not_found", "Transfer request was not found.");
      }

      const payloadHash = hashRequestPayload({
        eventType: event.eventType,
        payload: event.payload,
        failureReason: event.failureReason ?? null,
        amountMinor: event.amountMinor?.toString() ?? null,
        currency: event.currency ?? null,
        effectiveAt: event.effectiveAt?.toISOString() ?? null
      });
      const id = crypto.randomUUID();
      const inserted = await tx.externalTransferEvent.createMany({
        data: {
          id,
          transferRequestId: match.id,
          provider: event.provider,
          providerEventId: event.providerEventId,
          eventType: event.eventType,
          payload: (event.rawPayload ?? event.payload) as Prisma.InputJsonValue,
          payloadHash,
          source,
          contractVersion,
          amountMinor: event.amountMinor ?? null,
          currency: event.currency ?? null,
          effectiveAt: event.effectiveAt ?? null,
          failureReason: event.failureReason ?? null
        },
        skipDuplicates: true
      });

      if (inserted.count === 1) return { id, conflict: false };
      const existing = await tx.externalTransferEvent.findUniqueOrThrow({
        where: { provider_providerEventId: { provider: event.provider, providerEventId: event.providerEventId } }
      });
      const previousHash = existing.payloadHash ?? hashRequestPayload({
        eventType: existing.eventType, payload: existing.payload, failureReason: null,
        amountMinor: null, currency: null, effectiveAt: null
      });
      const conflict = existing.transferRequestId !== match.id || previousHash !== payloadHash;
      if (conflict) {
        await this.recordConflict(tx, {
          provider: event.provider, providerEventId: event.providerEventId,
          intentId: match.id, existingIntentId: existing.transferRequestId,
          receivedHash: payloadHash, existingHash: previousHash,
          receivedPayload: (event.rawPayload ?? event.payload) as Prisma.InputJsonValue
        });
      }
      return { id: existing.id, conflict };
    });
  }

  async applyObservation(observationId: string) {
    const transfer = await this.prisma.$transaction(async (tx) => {
      const event = await tx.externalTransferEvent.findUniqueOrThrow({ where: { id: observationId } });
      await tx.$queryRaw`SELECT id FROM transfer_request WHERE id = ${event.transferRequestId}::uuid FOR NO KEY UPDATE`;
      const transferRecord = await tx.transferRequest.findUniqueOrThrow({
        where: { id: event.transferRequestId }, include: transferWithSourceLedger
      });
      const result = this.findObservationConflict(transferRecord, event);
      const applied = await tx.externalTransferEvent.updateMany({
        where: { id: event.id, processedAt: null, payloadHash: { not: null } },
        data: { processedAt: new Date(), applicationResult: result ?? "APPLIED" }
      });
      if (applied.count === 0) return transferRecord;

      if (result) {
        await this.recordConflict(tx, {
          provider: event.provider, providerEventId: event.providerEventId ?? event.id,
          intentId: transferRecord.id, existingIntentId: transferRecord.id,
          receivedHash: event.payloadHash ?? "", existingHash: hashRequestPayload({
            status: transferRecord.status, amountMinor: transferRecord.amountMinor.toString(), currency: transferRecord.currency
          }),
          reason: result
        });
      }
      const updated = result ? transferRecord : await this.applyTransferOutcome(tx, transferRecord, event);
      if (!result && (updated.status === "SETTLED" || updated.status === "COMPENSATED")) {
        await this.dispatch.recordFinalEvidence(tx, updated.id, "TRANSFER");
      }
      if (!result && event.eventType === "ACKNOWLEDGED" && updated.status === "PENDING_EXTERNAL") {
        await this.dispatch.recordAcknowledgement(tx, updated.id, "TRANSFER");
      }
      await this.auditService.recordInTransaction(
        tx,
        {
          correlationId: updated.correlationId ?? crypto.randomUUID(),
          idempotencyKey: updated.idempotencyKey,
          actor: { actorId: `external-rail:${event.provider}`, actorType: "SYSTEM", roles: [] }
        },
        {
          actionType: result ? "transfer.external_outcome_conflict" : this.mapAuditAction(event.eventType, transferRecord.status, updated.status),
          resourceType: "transfer_request",
          resourceId: updated.id,
          metadata: {
            provider: event.provider,
            providerEventId: event.providerEventId,
            providerStatus: event.eventType,
            previousStatus: transferRecord.status,
            currentStatus: updated.status
          }
        }
      );
      return updated;
    });
    return mapTransferResponse(transfer, this.config.externalRailDefaultProvider);
  }

  private recordConflict(tx: Prisma.TransactionClient, data: Prisma.ProviderEventConflictCreateManyInput) {
    return tx.providerEventConflict.createMany({ data, skipDuplicates: true });
  }

  private findObservationConflict(transfer: TransferWithSourceLedger, event: ExternalTransferEvent): string | null {
    if ((event.amountMinor !== null && event.amountMinor !== transfer.amountMinor) ||
        (event.currency !== null && event.currency !== transfer.currency)) return "AMOUNT_OR_CURRENCY_MISMATCH";
    if ((event.eventType === "SETTLED" && transfer.status === "COMPENSATED") ||
        (event.eventType === "FAILED" && transfer.status === "SETTLED")) return "CONFLICTING_TERMINAL_OUTCOME";
    return null;
  }

  private async replayInbox(): Promise<void> {
    const cursor = this.inboxCursor;
    const rows = await this.prisma.externalTransferEvent.findMany({
      where: {
        processedAt: null, payloadHash: { not: null },
        ...(cursor ? { OR: [
          { createdAt: { gt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { gt: cursor.id } }
        ] } : {})
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 32,
      select: { id: true, createdAt: true }
    });
    this.inboxCursor = rows.length === 32 ? rows.at(-1) : undefined;
    for (const { id } of rows) {
      try {
        await this.applyObservation(id);
      } catch (error) {
        this.logger.warn({ message: "Transfer observation remains pending", observationId: id, errorType: error instanceof Error ? error.name : typeof error });
      }
    }
  }

  private async applyTransferOutcome(
    tx: Prisma.TransactionClient,
    transferRecord: TransferWithSourceLedger,
    event: ExternalTransferEvent
  ) {
    if (event.eventType === "ACKNOWLEDGED") {
      return transferRecord;
    }

    if (event.eventType === "SETTLED") {
      if (transferRecord.status === "PENDING_EXTERNAL") {
        const settledAt = event.effectiveAt ?? new Date();
        if (event.amountMinor !== null && event.currency !== null && transferRecord.dispatchRequired) {
          const amount = Money.fromMinorUnits(transferRecord.currency, transferRecord.amountMinor);
          const clearing = await this.ledgerService.findSystemLedgerAccount(tx, "CLEARING", amount.currency);
          const settlement = await this.ledgerService.findSystemLedgerAccount(tx, "EXTERNAL_SETTLEMENT", amount.currency);
          await this.ledgerService.postJournalEntry(tx, {
            transferRequestId: transferRecord.id,
            effectiveAt: settledAt,
            sourceOperationType: "INTERBANK_TRANSFER_SETTLED",
            effectKey: `transfer:${transferRecord.id}:settled`,
            correlationId: transferRecord.correlationId ?? undefined,
            postings: [
              { ledgerAccountId: clearing.id, direction: "DEBIT", amount },
              { ledgerAccountId: settlement.id, direction: "CREDIT", amount }
            ]
          });
        }
        await tx.transferRequest.update({
          where: {
            id: transferRecord.id
          },
          data: {
            status: "SETTLED",
            settledAt
          }
        });

        return {
          ...transferRecord,
          status: "SETTLED",
          settledAt
        };
      }

      return transferRecord;
    }

    if (event.eventType === "FAILED" && transferRecord.status === "PENDING_EXTERNAL" && transferRecord.sourceAccount.ledgerAccount) {
      const clearingLedgerAccount = await this.ledgerService.findSystemLedgerAccount(
        tx,
        "CLEARING",
        transferRecord.currency
      );
      const amount = Money.fromMinorUnits(transferRecord.currency, transferRecord.amountMinor);

      await tx.transferRequest.update({
        where: {
          id: transferRecord.id
        },
        data: {
          status: "FAILED",
          failureReason: event.failureReason ?? "External rail rejected the transfer."
        }
      });

      await this.ledgerService.postJournalEntry(tx, {
        transferRequestId: transferRecord.id,
        effectiveAt: event.effectiveAt ?? new Date(),
        sourceOperationType: "INTERBANK_TRANSFER_COMPENSATION",
        effectKey: `transfer:${transferRecord.id}:compensation`,
        description: `Reversal of initiated transfer ${transferRecord.id} after provider rejection.`,
        correlationId: transferRecord.correlationId ?? undefined,
        idempotencyKey: transferRecord.idempotencyKey,
        postings: [
          {
            ledgerAccountId: clearingLedgerAccount.id,
            direction: "DEBIT",
            amount
          },
          {
            ledgerAccountId: transferRecord.sourceAccount.ledgerAccount.id,
            direction: "CREDIT",
            amount
          }
        ]
      });

      await tx.transferRequest.update({
        where: {
          id: transferRecord.id
        },
        data: {
          status: "COMPENSATED"
        }
      });

      await tx.externalTransferEvent.create({
        data: {
          transferRequestId: transferRecord.id,
          provider: event.provider,
          providerEventId: `${event.providerEventId}:compensated`,
          eventType: "COMPENSATED",
          payload: {
            compensated: true,
            sourceProviderEventId: event.providerEventId
          } as Prisma.InputJsonValue,
          processedAt: new Date()
        }
      });

      return {
        ...transferRecord,
        status: "COMPENSATED",
        failureReason: event.failureReason ?? "External rail rejected the transfer."
      };
    }

    return transferRecord;
  }

  private mapAuditAction(
    eventType: ExternalTransferEvent["eventType"],
    previousStatus: string,
    currentStatus: string
  ) {
    if (eventType === "ACKNOWLEDGED") {
      return "transfer.external_acknowledged";
    }

    if (previousStatus === currentStatus) {
      return "transfer.external_outcome_ignored";
    }

    return currentStatus === "COMPENSATED" ? "transfer.compensated" : "transfer.settled";
  }

  private async loadTransferOrThrow(transferRequestId: string) {
    const transfer = await this.prisma.transferRequest.findUnique({
      where: {
        id: transferRequestId
      },
      include: transferWithSourceLedger
    });

    if (!transfer) {
      throw new AppException(404, "transfer_not_found", "Transfer request was not found.");
    }

    return {
      ...transfer,
      externalRailProvider: transfer.externalRailProvider ?? this.config.externalRailDefaultProvider
    };
  }

  private mapTransferForAdapter(transfer: TransferWithSourceLedger, acceptUntil?: Date): ExternalRailTransfer {
    if (!transfer.externalReference) {
      throw new AppException(500, "external_reference_missing", "External transfer is missing an external reference.");
    }

    return {
      transferRequestId: transfer.id,
      externalReference: transfer.externalReference,
      destinationExternalAccountNumber: transfer.destinationExternalAccountNumber,
      amountMinor: transfer.amountMinor,
      currency: transfer.currency,
      ...(acceptUntil ? { acceptUntil } : {})
    };
  }
}
