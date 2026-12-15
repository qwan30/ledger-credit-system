import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import type { PaymentDispatch, Prisma } from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import { PrismaService } from "@/common/prisma/prisma.service";
import { canRepeatUncertainSubmission } from "./dispatch-policy";

export type DispatchOutcome = "ACKNOWLEDGED" | "FINAL" | "REVIEW" | "UNKNOWN";

interface DispatchIntent {
  intentId: string;
  kind: string;
  provider: string;
  reference: string;
  contractVersion: string;
}

interface DispatchHandler {
  retryWindowMs(dispatch: PaymentDispatch): number;
  submit(dispatch: PaymentDispatch): Promise<DispatchOutcome>;
  query(dispatch: PaymentDispatch): Promise<DispatchOutcome>;
}

interface Claim {
  dispatch: PaymentDispatch;
  attemptId: string;
  action: "SUBMIT" | "QUERY";
}

const pollIntervalMs = 250;
const leaseMs = 30_000;
const uncertaintyBudgetMs = 120_000;
const maxConcurrent = 4;

@Injectable()
export class PaymentDispatchService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PaymentDispatchService.name);
  private readonly handlers = new Map<string, DispatchHandler>();
  private timer?: NodeJS.Timeout;
  private activeDrain: Promise<void> | undefined;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppConfigService) private readonly config: AppConfigService
  ) {}

  register(kind: string, handler: DispatchHandler): void {
    if (this.handlers.has(kind)) throw new Error(`Duplicate payment dispatch handler for ${kind}`);
    this.handlers.set(kind, handler);
  }

  onApplicationBootstrap(): void {
    if (this.config.paymentDispatchPaused) return;
    this.timer = setInterval(() => {
      void this.drain().catch((error: unknown) => {
        this.logger.error({ message: "Payment dispatch scan failed", errorType: error instanceof Error ? error.name : typeof error });
      });
    }, pollIntervalMs).unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    try {
      await this.activeDrain;
    } catch {
      // The polling caller logs scan failures.
    }
  }

  enqueue(tx: Prisma.TransactionClient, intent: DispatchIntent): Promise<PaymentDispatch> {
    return tx.paymentDispatch.create({ data: intent });
  }

  async holdUnverified(tx: Prisma.TransactionClient, intent: DispatchIntent, reason: string): Promise<void> {
    await tx.paymentDispatch.createMany({
      data: { ...intent, status: "REVIEW", lastError: reason },
      skipDuplicates: true
    });
  }

  async recordFinalEvidence(tx: Prisma.TransactionClient, intentId: string, kind: string): Promise<void> {
    await tx.paymentDispatch.updateMany({
      where: { intentId, kind, status: { not: "FINAL" } },
      data: { status: "FINAL", leaseExpiresAt: null, leaseVersion: { increment: 1 }, lastError: null }
    });
  }

  async recordAcknowledgement(tx: Prisma.TransactionClient, intentId: string, kind: string): Promise<void> {
    const now = new Date();
    const waitMs = this.config.externalRailReconciliationMinAgeSeconds * 1_000;
    await tx.paymentDispatch.updateMany({
      where: { intentId, kind, acknowledgedAt: null, status: { not: "FINAL" } },
      data: {
        status: "ACKNOWLEDGED", acknowledgedAt: now, lastError: null, leaseExpiresAt: null,
        leaseVersion: { increment: 1 }, nextActionAt: new Date(now.getTime() + waitMs),
        verificationDeadlineAt: new Date(now.getTime() + Math.max(uncertaintyBudgetMs, 3 * waitMs))
      }
    });
  }

  async redrive(tx: Prisma.TransactionClient, intent: Pick<DispatchIntent, "intentId" | "kind">): Promise<void> {
    const [row] = await tx.$queryRaw<PaymentDispatch[]>`
      SELECT * FROM payment_dispatch
      WHERE "intentId" = ${intent.intentId}::uuid AND kind = ${intent.kind}
      FOR UPDATE
    `;
    if (!row || row.status === "FINAL") {
      throw new AppException(409, "dispatch_not_redriveable", "Payment has no pending dispatch work.");
    }
    const now = new Date();
    if (row.leaseExpiresAt && row.leaseExpiresAt > now) {
      throw new AppException(409, "dispatch_lease_active", "A worker is handling this payment.");
    }
    await tx.paymentDispatch.update({
      where: { id: row.id },
      data: {
        status: row.acknowledgedAt || row.status === "ACKNOWLEDGED" ? "ACKNOWLEDGED" : row.status === "READY" ? "READY" : "UNKNOWN",
        leaseExpiresAt: null,
        leaseVersion: { increment: 1 },
        nextActionAt: now,
        verificationDeadlineAt: new Date(now.getTime() + uncertaintyBudgetMs)
      }
    });
  }

  drain(): Promise<void> {
    if (this.config.paymentDispatchPaused) return Promise.resolve();
    this.activeDrain ??= this.runBatch().finally(() => { this.activeDrain = undefined; });
    return this.activeDrain;
  }

  async claim(): Promise<Claim[]> {
    const kinds = [...this.handlers.keys()];
    if (kinds.length === 0) return [];
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<PaymentDispatch[]>`
        SELECT * FROM payment_dispatch
        WHERE status IN ('READY', 'SENDING', 'UNKNOWN', 'ACKNOWLEDGED')
          AND kind = ANY(${kinds})
          AND "nextActionAt" <= CURRENT_TIMESTAMP
          AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= CURRENT_TIMESTAMP)
        ORDER BY "nextActionAt", id
        LIMIT ${maxConcurrent}
        FOR UPDATE SKIP LOCKED
      `;
      const now = new Date();
      const claims: Claim[] = [];
      for (const row of rows) {
        const action = row.status === "READY" ? "SUBMIT" : "QUERY";
        await tx.paymentDispatchAttempt.updateMany({
          where: { dispatchId: row.id, completedAt: null },
          data: { result: "LEASE_EXPIRED", completedAt: now }
        });
        const dispatch = await tx.paymentDispatch.update({
          where: { id: row.id },
          data: {
            status: action === "SUBMIT" ? "SENDING" : row.status === "SENDING" ? "UNKNOWN" : row.status,
            leaseVersion: { increment: 1 },
            leaseExpiresAt: new Date(now.getTime() + leaseMs),
            ...(action === "SUBMIT" ? {
              firstSendAt: now,
              verificationDeadlineAt: new Date(now.getTime() + uncertaintyBudgetMs)
            } : {})
          }
        });
        const attempt = await tx.paymentDispatchAttempt.create({
          data: { dispatchId: row.id, leaseVersion: dispatch.leaseVersion, action }
        });
        claims.push({ dispatch, attemptId: attempt.id, action });
      }
      return claims;
    });
  }

  private async runBatch(): Promise<void> {
    const claims = await this.claim();
    const results = await Promise.allSettled(claims.map((claim) => this.process(claim)));
    for (const result of results) {
      if (result.status === "rejected") {
        this.logger.error({ message: "Payment dispatch attempt could not be persisted", errorType: result.reason instanceof Error ? result.reason.name : typeof result.reason });
      }
    }
  }

  private async process(claim: Claim): Promise<void> {
    const { dispatch } = claim;
    const handler = this.handlers.get(dispatch.kind);
    if (!handler) throw new Error(`Missing payment dispatch handler for ${dispatch.kind}`);
    let outcome: DispatchOutcome = "UNKNOWN";
    let reason = "NO_PROVIDER_CONFIRMATION";
    let activeAttemptId = claim.attemptId;
    try {
      outcome = claim.action === "SUBMIT" ? await handler.submit(dispatch) : await handler.query(dispatch);
      const now = new Date();
      if (claim.action === "QUERY" && outcome === "UNKNOWN" && dispatch.status !== "ACKNOWLEDGED" && !dispatch.acknowledgedAt &&
          dispatch.verificationDeadlineAt && dispatch.verificationDeadlineAt > now &&
          canRepeatUncertainSubmission(dispatch.firstSendAt, now, handler.retryWindowMs(dispatch))) {
        const retry = await this.beginRetry(claim, now);
        if (!retry) return;
        activeAttemptId = retry.id;
        outcome = await handler.submit(dispatch);
      }
    } catch (error) {
      reason = "PROVIDER_OR_APPLICATION_ERROR";
      this.logger.warn({
        message: "Payment dispatch outcome needs verification",
        dispatchId: dispatch.id,
        errorType: error instanceof Error ? error.name : typeof error
      });
    }

    const now = new Date();
    const acknowledgedDelay = this.config.externalRailReconciliationMinAgeSeconds * 1_000;
    const firstAcknowledgement = outcome === "ACKNOWLEDGED" && !dispatch.acknowledgedAt;
    const verificationDeadlineAt = firstAcknowledgement
      ? new Date(now.getTime() + Math.max(uncertaintyBudgetMs, 3 * acknowledgedDelay))
      : dispatch.verificationDeadlineAt;
    const pastDeadline = !verificationDeadlineAt || now >= verificationDeadlineAt;
    const status = outcome === "FINAL" ? "FINAL" : outcome === "REVIEW" || pastDeadline ? "REVIEW" :
      outcome === "ACKNOWLEDGED" || dispatch.status === "ACKNOWLEDGED" ? "ACKNOWLEDGED" : "UNKNOWN";
    const retryDelay = status === "ACKNOWLEDGED" ? acknowledgedDelay :
      Math.min(15_000, 500 * 2 ** Math.min(5, dispatch.leaseVersion)) + Math.floor(Math.random() * 250);
    const nextActionAt = new Date(Math.min(now.getTime() + retryDelay, verificationDeadlineAt?.getTime() ?? Infinity));
    const lastError = status === "REVIEW" ? outcome === "REVIEW" ? "PROVIDER_EVIDENCE_CONFLICT" : "VERIFICATION_DEADLINE_EXPIRED" :
      outcome === "UNKNOWN" ? reason : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentDispatchAttempt.updateMany({
        where: { id: activeAttemptId, completedAt: null },
        data: { result: outcome === "UNKNOWN" ? reason : outcome, completedAt: now }
      });
      const updated = await tx.paymentDispatch.updateMany({
        where: { id: dispatch.id, leaseVersion: dispatch.leaseVersion, leaseExpiresAt: { gt: now } },
        data: { status, lastError, nextActionAt, verificationDeadlineAt, leaseExpiresAt: null,
          ...(firstAcknowledgement ? { acknowledgedAt: now } : {}) }
      });
      if (status === "REVIEW" && updated.count === 1) {
        this.logger.warn({ message: "Payment dispatch requires Ops review", intentId: dispatch.intentId, provider: dispatch.provider });
      }
    });
  }

  private async beginRetry(claim: Claim, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      const { dispatch } = claim;
      const lease = await tx.paymentDispatch.updateMany({
        where: { id: dispatch.id, leaseVersion: dispatch.leaseVersion, leaseExpiresAt: { gt: now },
          status: "UNKNOWN", acknowledgedAt: null },
        data: { status: "SENDING" }
      });
      if (lease.count !== 1) return null;
      await tx.paymentDispatchAttempt.update({
        where: { id: claim.attemptId },
        data: { completedAt: now, result: "NO_PROVIDER_CONFIRMATION" }
      });
      return tx.paymentDispatchAttempt.create({
        data: { dispatchId: dispatch.id, leaseVersion: dispatch.leaseVersion, action: "SUBMIT" }
      });
    });
  }
}
