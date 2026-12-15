import { timingSafeEqual } from "node:crypto";
import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { JobsService } from "@/common/jobs/jobs.service";
import { Money } from "@/common/money/money";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import type { ExternalRailTransfer, NormalizedExternalRailEvent } from "@/modules/transfers/external-rail.adapter";
import { ExternalRailRegistry } from "@/modules/transfers/external-rail.registry";
import { LedgerService } from "@/modules/ledger/ledger.service";
import { mapTransferResponse } from "@/modules/transfers/transfer-response.mapper";

const transferWithSourceLedger = {
  sourceAccount: { include: { ledgerAccount: true } }
} satisfies Prisma.TransferRequestInclude;

type TransferWithSourceLedger = Prisma.TransferRequestGetPayload<{ include: typeof transferWithSourceLedger }>;

@Injectable()
export class ExternalRailService implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LedgerService) private readonly ledgerService: LedgerService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(JobsService) private readonly jobsService: JobsService,
    @Inject(ExternalRailRegistry) private readonly externalRailRegistry: ExternalRailRegistry,
    @Inject(AppConfigService) private readonly config: AppConfigService
  ) {}

  async onModuleInit(): Promise<void> {
    await this.jobsService.registerHandler<{ transferRequestId: string }>("external-transfer.submit", async (payload) => {
      await this.processQueuedSubmission(payload.transferRequestId);
    });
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

  async enqueueTransferSubmission(transferRequestId: string): Promise<void> {
    await this.jobsService.publish("external-transfer.submit", {
      transferRequestId
    });
  }

  async ingestProviderEvent(provider: string, payload: unknown) {
    const adapter = this.externalRailRegistry.get(provider);
    const normalizedEvent = await adapter.normalizeInboundEvent(payload);
    return this.applyNormalizedEvent(normalizedEvent);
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
      processedAt: event.processedAt?.toISOString(),
      createdAt: event.createdAt.toISOString()
    }));
  }

  async reconcileTransfer(transferRequestId: string, context: RequestContext) {
    const transfer = await this.loadTransferOrThrow(transferRequestId);
    const adapter = this.externalRailRegistry.get(transfer.externalRailProvider);
    const normalizedEvent = await adapter.reconcileTransfer(this.mapTransferForAdapter(transfer));

    if (normalizedEvent) {
      await this.applyNormalizedEvent(normalizedEvent);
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
    const transfer = await this.loadTransferOrThrow(transferRequestId);

    if (transfer.status !== "PENDING_EXTERNAL") {
      throw new AppException(
        409,
        "transfer_not_redriveable",
        "Only transfers pending an external rail outcome may be re-driven."
      );
    }

    await this.enqueueTransferSubmission(transferRequestId);
    await this.auditService.record(context, {
      actionType: "transfer.redriven",
      resourceType: "transfer_request",
      resourceId: transferRequestId,
      metadata: {
        provider: transfer.externalRailProvider
      }
    });

    return {
      transferRequestId,
      accepted: true
    };
  }

  private async processQueuedSubmission(transferRequestId: string): Promise<void> {
    const transfer = await this.loadTransferOrThrow(transferRequestId);

    if (transfer.status !== "PENDING_EXTERNAL") {
      return;
    }

    const adapter = this.externalRailRegistry.get(transfer.externalRailProvider);
    const events = await adapter.submitTransfer(this.mapTransferForAdapter(transfer));

    for (const event of events) {
      await this.applyNormalizedEvent(event);
    }
  }

  private async applyNormalizedEvent(event: NormalizedExternalRailEvent) {
    const transfer = await this.prisma.$transaction(async (tx) => {
      const transfers = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM transfer_request
        WHERE "transferType" = 'INTERBANK'
          AND COALESCE("externalRailProvider", ${this.config.externalRailDefaultProvider}) = ${event.provider}
          ${event.transferRequestId ? Prisma.sql`AND id = ${event.transferRequestId}::uuid` : Prisma.empty}
          ${event.externalReference ? Prisma.sql`AND "externalReference" = ${event.externalReference}` : Prisma.empty}
        ORDER BY id
        LIMIT 2
        FOR NO KEY UPDATE
      `;

      const [match] = transfers;
      if (!match || transfers.length !== 1) {
        throw new AppException(404, "transfer_not_found", "Transfer request was not found.");
      }

      const transferRecord = await tx.transferRequest.findUniqueOrThrow({
        where: { id: match.id },
        include: transferWithSourceLedger
      });

      const inserted = await tx.externalTransferEvent.createMany({
        data: {
          transferRequestId: transferRecord.id,
          provider: event.provider,
          providerEventId: event.providerEventId,
          eventType: event.eventType,
          payload: event.payload as Prisma.InputJsonValue,
          processedAt: new Date()
        },
        skipDuplicates: true
      });

      if (inserted.count === 0) {
        const existing = await tx.externalTransferEvent.findUniqueOrThrow({
          where: {
            provider_providerEventId: { provider: event.provider, providerEventId: event.providerEventId }
          },
          select: { transferRequestId: true }
        });
        if (existing.transferRequestId !== transferRecord.id) {
          throw new AppException(409, "external_event_conflict", "External rail event belongs to another transfer.");
        }
        return transferRecord;
      }

      const updated = await this.applyTransferOutcome(tx, transferRecord, event);
      await this.auditService.recordInTransaction(
        tx,
        {
          correlationId: updated.correlationId ?? crypto.randomUUID(),
          idempotencyKey: updated.idempotencyKey,
          actor: { actorId: `external-rail:${event.provider}`, actorType: "SYSTEM", roles: [] }
        },
        {
          actionType: this.mapAuditAction(event.eventType, transferRecord.status, updated.status),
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

  private async applyTransferOutcome(
    tx: Prisma.TransactionClient,
    transferRecord: TransferWithSourceLedger,
    event: NormalizedExternalRailEvent
  ) {
    if (event.eventType === "ACKNOWLEDGED") {
      return transferRecord;
    }

    if (event.eventType === "SETTLED") {
      if (transferRecord.status === "PENDING_EXTERNAL") {
        const settledAt = new Date();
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

    if (transferRecord.status === "PENDING_EXTERNAL" && transferRecord.sourceAccount.ledgerAccount) {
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
        effectiveAt: new Date(),
        sourceOperationType: "INTERBANK_TRANSFER_COMPENSATION",
        description: "Automatic compensation for failed external transfer",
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
    eventType: NormalizedExternalRailEvent["eventType"],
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

  private mapTransferForAdapter(transfer: {
    id: string;
    externalReference: string | null;
    destinationExternalAccountNumber: string | null;
  }): ExternalRailTransfer {
    if (!transfer.externalReference) {
      throw new AppException(500, "external_reference_missing", "External transfer is missing an external reference.");
    }

    return {
      transferRequestId: transfer.id,
      externalReference: transfer.externalReference,
      destinationExternalAccountNumber: transfer.destinationExternalAccountNumber
    };
  }
}
