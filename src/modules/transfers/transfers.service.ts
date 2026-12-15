import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import { assertAuthenticated, assertCustomerOwnsResource } from "@/common/auth/authorization";
import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import { hashRequestPayload } from "@/common/idempotency/hash-request";
import { IdempotencyService } from "@/common/idempotency/idempotency.service";
import type { RequestContext } from "@/common/http/request-context";
import { Money } from "@/common/money/money";
import { PrismaService } from "@/common/prisma/prisma.service";
import { lockAccountsForUpdate } from "@/common/prisma/row-locks";
import { AuditService } from "@/modules/audit/audit.service";
import { ExternalRailRegistry } from "@/modules/transfers/external-rail.registry";
import { LedgerService } from "@/modules/ledger/ledger.service";
import { PaymentDispatchService } from "@/modules/payment-dispatch/payment-dispatch.service";
import { mapTransferResponse } from "@/modules/transfers/transfer-response.mapper";
import type { CreateTransferRequest } from "@/modules/transfers/transfers.schemas";

interface TransferMutationResult {
  statusCode: number;
  body: unknown;
}

@Injectable()
export class TransfersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(LedgerService) private readonly ledgerService: LedgerService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(IdempotencyService) private readonly idempotencyService: IdempotencyService,
    @Inject(ExternalRailRegistry) private readonly externalRailRegistry: ExternalRailRegistry,
    @Inject(PaymentDispatchService) private readonly dispatch: PaymentDispatchService
  ) {}

  async createTransfer(input: CreateTransferRequest, context: RequestContext) {
    assertAuthenticated(context);

    if (!context.idempotencyKey || context.idempotencyKey.length > 128) {
      throw new AppException(400, "missing_idempotency_key", "Idempotency-Key header is required.");
    }

    if (
      input.destination.type === "INTERNAL_ACCOUNT" &&
      input.sourceAccountId === input.destination.accountId
    ) {
      throw new AppException(422, "same_source_and_destination", "Source and destination accounts must be different.");
    }

    if (!this.config.supportedCurrencies.includes(input.amount.currency)) {
      throw new AppException(422, "unsupported_currency", `Unsupported currency ${input.amount.currency}.`);
    }

    const idempotencyKey = context.idempotencyKey;
    const correlationId = context.correlationId;
    const actorScope = `${context.actor.actorType}:${context.actor.actorId}`;
    const adapter =
      input.destination.type === "EXTERNAL_BANK"
        ? this.externalRailRegistry.get(input.destination.provider ?? this.config.externalRailDefaultProvider)
        : null;
    const externalRailProvider = adapter?.provider ?? null;
    const amount = Money.fromMinorUnits(input.amount.currency, input.amount.minorUnits);
    if (amount.minorUnits <= 0n || amount.minorUnits > 999_999_999_999_999_999n) {
      throw new AppException(422, "invalid_amount", "Transfer amount is outside the supported minor-unit range.");
    }
    const normalized = { ...input, amount: amount.toWireString() };
    let compatibleRequestHash: string | undefined;
    if (input.destination.type === "EXTERNAL_BANK" && externalRailProvider) {
      const { type, bankCode, accountNumber, accountName } = input.destination;
      const provider = externalRailProvider;
      normalized.destination = { type, provider, bankCode, accountNumber, accountName };
      compatibleRequestHash = hashRequestPayload({
        ...normalized, destination: { type, bankCode, accountNumber, accountName, provider }
      });
    }
    const requestHash = hashRequestPayload(normalized);
    const operation = `transfer.create:${actorScope}`;

    const transactionalResult = await this.prisma.$transaction<TransferMutationResult>(async (tx) => {
      await this.idempotencyService.lock(tx, operation, idempotencyKey);
      const legacy = await this.findLegacyReplay(tx, context.actor, idempotencyKey, hashRequestPayload(input));
      if (legacy) return legacy;
      const idempotency = await this.idempotencyService.begin(tx, operation, idempotencyKey, requestHash, compatibleRequestHash);

      if (idempotency.replay) {
        return {
          statusCode: idempotency.replay.statusCode,
          body: idempotency.replay.body
        };
      }

      const accountsToLock =
        input.destination.type === "INTERNAL_ACCOUNT"
          ? [input.sourceAccountId, input.destination.accountId]
          : [input.sourceAccountId];
      await lockAccountsForUpdate(tx, accountsToLock);

      const sourceAccount = await tx.account.findUnique({
        where: { id: input.sourceAccountId },
        include: {
          ledgerAccount: true,
          balanceProjection: true
        }
      });

      if (!sourceAccount?.ledgerAccount) {
        throw new AppException(404, "source_account_not_found", "Source account was not found.");
      }

      assertCustomerOwnsResource(context, sourceAccount.customerId);

      if (sourceAccount.status !== "ACTIVE") {
        throw new AppException(409, "source_account_inactive", "Source account is not active.");
      }

      if (sourceAccount.currency !== input.amount.currency) {
        throw new AppException(422, "currency_mismatch", "Transfer currency must match the source account currency.");
      }

      const currentBalance = sourceAccount.balanceProjection?.currentMinor ?? 0n;
      if (currentBalance < amount.minorUnits) {
        throw new AppException(422, "insufficient_funds", "Source account does not have sufficient balance.");
      }

      const transferType = input.destination.type === "INTERNAL_ACCOUNT" ? "INTERNAL" : "INTERBANK";
      const transferId = randomUUID();
      const resolvedExternalRailProvider = externalRailProvider ?? this.config.externalRailDefaultProvider;
      const externalReference = transferType === "INTERBANK"
        ? `${resolvedExternalRailProvider.replace(/[^a-z0-9]+/g, "_")}_${transferId}`
        : null;
      const transfer = await tx.transferRequest.create({
        data: {
          id: transferId,
          transferType,
          status: transferType === "INTERBANK" ? "PENDING_EXTERNAL" : "RECEIVED",
          sourceAccountId: sourceAccount.id,
          amountMinor: amount.minorUnits,
          currency: amount.currency,
          idempotencyKey,
          idempotencyActorScope: actorScope,
          requestHash,
          correlationId,
          ...(input.destination.type === "INTERNAL_ACCOUNT"
            ? { destinationAccountId: input.destination.accountId }
            : {
                externalRailProvider: resolvedExternalRailProvider,
                externalReference,
                dispatchRequired: true,
                destinationExternalBankCode: input.destination.bankCode,
                destinationExternalAccountNumber: input.destination.accountNumber,
                destinationExternalAccountName: input.destination.accountName
              })
        }
      });

      if (input.destination.type === "INTERNAL_ACCOUNT") {
        await tx.transferRequest.update({
          where: { id: transfer.id },
          data: { status: "VALIDATED" }
        });
        const destinationAccount = await tx.account.findUnique({
          where: { id: input.destination.accountId },
          include: { ledgerAccount: true }
        });

        if (!destinationAccount?.ledgerAccount) {
          throw new AppException(404, "destination_account_not_found", "Destination account was not found.");
        }

        if (destinationAccount.currency !== amount.currency) {
          throw new AppException(422, "currency_mismatch", "Destination account currency must match the transfer currency.");
        }

        await tx.transferRequest.update({
          where: { id: transfer.id },
          data: { status: "PENDING_LEDGER" }
        });

        await this.ledgerService.postJournalEntry(tx, {
          transferRequestId: transfer.id,
          effectiveAt: new Date(),
          sourceOperationType: "INTERNAL_TRANSFER",
          description: input.purpose,
          correlationId,
          idempotencyKey,
          postings: [
            {
              ledgerAccountId: sourceAccount.ledgerAccount.id,
              direction: "DEBIT",
              amount
            },
            {
              ledgerAccountId: destinationAccount.ledgerAccount.id,
              direction: "CREDIT",
              amount
            }
          ]
        });

        const settledTransfer = await tx.transferRequest.update({
          where: { id: transfer.id },
          data: {
            status: "SETTLED",
            settledAt: new Date()
          }
        });

        const responseBody = {
          data: {
            transferRequestId: settledTransfer.id,
            status: settledTransfer.status,
            correlationId: settledTransfer.correlationId
          }
        };

        await this.idempotencyService.complete(
          tx,
          idempotency.recordId!,
          200,
          responseBody,
          "transfer_request",
          settledTransfer.id
        );
        await this.auditService.recordInTransaction(tx, context, {
          actionType: "transfer.created",
          resourceType: "transfer_request",
          resourceId: settledTransfer.id,
          metadata: {
            transferType,
            status: settledTransfer.status
          }
        });

        return {
          statusCode: 200,
          body: responseBody
        };
      }

      const clearingLedgerAccount = await this.ledgerService.findSystemLedgerAccount(tx, "CLEARING", amount.currency);
      if (!externalReference) throw new Error("Interbank transfer requires a provider reference.");

      await this.ledgerService.postJournalEntry(tx, {
        transferRequestId: transfer.id,
        effectiveAt: new Date(),
        sourceOperationType: "INTERBANK_TRANSFER_INITIATED",
        effectKey: `transfer:${transfer.id}:initiated`,
        description: input.purpose,
        correlationId,
        idempotencyKey,
        postings: [
          {
            ledgerAccountId: sourceAccount.ledgerAccount.id,
            direction: "DEBIT",
            amount
          },
          {
            ledgerAccountId: clearingLedgerAccount.id,
            direction: "CREDIT",
            amount
          }
        ]
      });

      await tx.externalTransferEvent.create({
        data: {
          transferRequestId: transfer.id,
          provider: resolvedExternalRailProvider,
          providerEventId: `${transfer.id}:submitted`,
          eventType: "SUBMITTED",
          payload: { externalReference }
        }
      });
      await this.dispatch.enqueue(tx, {
        intentId: transfer.id,
        kind: "TRANSFER",
        provider: resolvedExternalRailProvider,
        reference: externalReference,
        contractVersion: adapter?.contractVersion ?? "local-v1"
      });

      const responseBody = {
        data: {
          transferRequestId: transfer.id,
          status: "PENDING_EXTERNAL",
          correlationId
        }
      };

      await this.idempotencyService.complete(
        tx,
        idempotency.recordId!,
        202,
        responseBody,
        "transfer_request",
        transfer.id
      );
      await this.auditService.recordInTransaction(tx, context, {
        actionType: "transfer.created",
        resourceType: "transfer_request",
        resourceId: transfer.id,
        metadata: {
          transferType,
          status: "PENDING_EXTERNAL"
        }
      });

      return {
        statusCode: 202,
        body: responseBody
      };
    });

    return {
      statusCode: transactionalResult.statusCode,
      body: transactionalResult.body
    };
  }

  private async findLegacyReplay(
    tx: Prisma.TransactionClient,
    actor: NonNullable<RequestContext["actor"]>,
    key: string,
    legacyHash: string
  ): Promise<TransferMutationResult | null> {
    const record = await this.idempotencyService.read(tx, "transfer.create", key);
    if (!record?.resourceId || record.resourceType !== "transfer_request") return null;
    const owned = await tx.auditEvent.findFirst({
      where: { resourceId: record.resourceId, resourceType: "transfer_request", actionType: "transfer.created" },
      select: { actorId: true, actorType: true }
    });
    if (owned?.actorId !== actor.actorId || owned.actorType !== actor.actorType) return null;
    if (legacyHash !== record.requestHash) {
      throw new AppException(409, "idempotency_conflict", "Idempotency key was already used with a different payload.");
    }
    if (!record.responseStatusCode || !record.responseBody) {
      throw new AppException(409, "idempotency_in_progress", "A request with this idempotency key is still in progress.");
    }
    return { statusCode: record.responseStatusCode, body: record.responseBody };
  }

  async getTransferById(transferRequestId: string, context: RequestContext) {
    const transfer = await this.prisma.transferRequest.findUnique({
      where: { id: transferRequestId },
      include: {
        sourceAccount: true,
        destinationAccount: true
      }
    });

    if (!transfer) {
      throw new AppException(404, "transfer_not_found", "Transfer request was not found.");
    }

    assertCustomerOwnsResource(context, transfer.sourceAccount.customerId);

    return mapTransferResponse(transfer, this.config.externalRailDefaultProvider);
  }
}
