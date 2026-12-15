import { Inject, Injectable } from "@nestjs/common";
import { Prisma, type SettlementPeriod } from "@prisma/client";

import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import { MerchantPaymentsService } from "@/modules/merchant-payments/merchant-payments.service";
import { readReconciliationInputs, type ReconciliationInputs } from "./settlement-inputs";
import { cleared, matchSettlement, settlementRuleVersion, type SettlementDecision } from "./settlement-matcher";
import { latestStatement, lockSettlementPeriod } from "./settlement-period.service";
import { ordered, settlementHash, settlementJson } from "./settlement-serialization";

const closeMoneyStates = ["CLOSED_CLEAR", "CLOSED_WITH_HOLDS"];
const periodPollMs = 30_000;

type Tx = Prisma.TransactionClient;

function evidenceSnapshot(result: SettlementDecision, fingerprints: { previous?: string } = {}) {
  return {
    dueAt: result.dueAt,
    caseDue: result.caseDue,
    code: result.code,
    exposureMinor: result.exposureMinor,
    facts: [...result.facts].sort((left, right) => left.intentId.localeCompare(right.intentId)),
    rows: [...result.rows].sort((left, right) => left.id.localeCompare(right.id)),
    ...fingerprints
  };
}

@Injectable()
export class SettlementReconciliationService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MerchantPaymentsService) private readonly merchant: MerchantPaymentsService
  ) {}

  reconcile(periodId: string, mode: ReconciliationInputs["mode"], context?: RequestContext) {
    return this.retrySnapshot(async (tx) => {
      const period = await lockSettlementPeriod(tx, periodId);
      return this.apply(tx, period, mode, context);
    });
  }

  close(periodId: string, actorId: string, key: string, context: RequestContext) {
    return this.retrySnapshot(async (tx) => {
      const period = await lockSettlementPeriod(tx, periodId);
      const previous = await tx.settlementCloseReport.findUnique({
        where: { periodId_actorId_idempotencyKey: { periodId, actorId, idempotencyKey: key } }
      });
      if (previous) return previous;
      const { run, decisions, statement } = await this.apply(tx, period, "FULL", context);
      const unresolved = decisions.filter((result) => !cleared(result.code));
      const approvals = await tx.settlementProposal.findMany({
        where: { exceptionCase: { periodId, status: "HELD" }, action: "APPROVE_HOLD", approvedAt: { not: null } },
        include: { exceptionCase: true }
      });
      const approvedByDecision = new Map(approvals
        .filter((approval) => approval.decisionId === approval.exceptionCase.decisionId)
        .map((approval) => [approval.decisionId, approval]));
      const held = unresolved.flatMap(({ id }) => {
        const approval = approvedByDecision.get(id);
        return approval ? [approval] : [];
      });
      const coverage = !!statement?.complete && period.cutoffAt <= run.createdAt;
      const status = !coverage || unresolved.length > held.length ? "INCOMPLETE"
        : held.length ? "CLOSED_WITH_HOLDS" : "CLOSED_CLEAR";
      const totals = {
        currency: period.currency,
        cutoffAt: period.cutoffAt.toISOString(),
        statementId: statement?.id ?? null,
        statementRowCount: statement?.rowCount ?? 0,
        statementGrossMinor: statement?.grossMinor ?? 0n,
        statementFeeMinor: statement?.feeMinor ?? 0n,
        statementNetMinor: statement?.netMinor ?? 0n,
        matched: decisions.filter(({ code }) => code === "MATCHED").length,
        clearedRejections: decisions.filter(({ code }) => code === "CLEARED_REJECTION").length,
        unresolved: unresolved.length,
        exposureMinor: unresolved.reduce((sum, decision) => sum + decision.exposureMinor, 0n),
        heldExposureMinor: held.reduce((sum, approval) => sum + approval.exceptionCase.exposureMinor, 0n),
        approvedHolds: held.map((approval) => ({ caseId: approval.caseId, proposalId: approval.id, decisionId: approval.decisionId })),
        changedSincePreviousReconciliation: run.changedCount
      };
      const report = await tx.settlementCloseReport.create({
        data: { periodId, runId: run.id, status, coverage, totals: settlementJson(totals), actorId, idempotencyKey: key }
      });
      await tx.settlementPeriod.update({ where: { id: periodId }, data: { status } });
      await this.audit.recordInTransaction(tx, context, {
        actionType: "settlement.period_close_evaluated", resourceType: "settlement_period", resourceId: periodId,
        metadata: { reportId: report.id, status, coverage }
      });
      return report;
    });
  }

  private async retrySnapshot<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(operation, { isolationLevel: "RepeatableRead", timeout: 30000 });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034" || attempt >= 2) throw error;
      }
    }
  }

  private async apply(tx: Tx, period: SettlementPeriod, mode: ReconciliationInputs["mode"], context?: RequestContext) {
    const now = new Date();
    const statement = await latestStatement(tx, period.id);
    const inputs = await readReconciliationInputs(tx, period, statement, now, mode);
    const matches = matchSettlement(inputs.facts, inputs.rows, now, period.currency);
    const results: SettlementDecision[] = [];
    for (const match of matches) {
      const outsideCutoff = match.code === "MATCHED" && match.facts.some((fact) =>
        fact.businessAt < period.startAt || fact.businessAt >= period.cutoffAt
      );
      if (outsideCutoff) {
        results.push(this.asException(match, "CUTOFF_MISMATCH"));
      } else if (period.kind === "MERCHANT_CAPTURE" && match.code === "MATCHED" && statement?.complete) {
        results.push(await this.recordReceipts(tx, match));
      } else {
        results.push(match);
      }
    }

    const previousByKey = new Map(inputs.heads.map((head) => [head.key, head]));
    const resultKeys = new Set(results.map(({ key }) => key));
    for (const head of inputs.heads) {
      if (head.decision.code !== "SUPERSEDED" && !resultKeys.has(head.key)) {
        results.push({ key: head.key, code: "SUPERSEDED", caseDue: false, dueAt: now, exposureMinor: 0n, facts: [], rows: [] });
      }
    }

    const run = await tx.settlementRun.create({ data: {
      periodId: period.id, statementId: statement?.id ?? null, mode: inputs.mode, keyCount: results.length,
      rulesVersion: settlementRuleVersion, sourceWatermark: inputs.sourceWatermark
    } });
    let changedCount = 0;
    for (const result of results) {
      const prior = previousByKey.get(result.key);
      const evidence = evidenceSnapshot(result, result.code === "SUPERSEDED" && prior
        ? { previous: prior.decision.fingerprint } : {});
      const fingerprint = settlementHash({ rules: settlementRuleVersion, evidence });
      if (prior?.decision.fingerprint === fingerprint) continue;
      const created = await tx.settlementDecisionVersion.create({ data: {
        runId: run.id, previousDecisionId: prior?.decisionId ?? null, key: result.key,
        fingerprint, code: result.code, exposureMinor: result.exposureMinor, caseDue: result.caseDue, dueAt: result.dueAt,
        intentIds: ordered(result.facts.map(({ intentId }) => intentId)),
        references: ordered([...result.facts, ...result.rows].map(({ reference }) => reference)),
        batchKeys: ordered([...result.facts, ...result.rows].map(({ batchKey }) => batchKey)),
        statementRowIds: ordered(result.rows.map(({ id }) => id)),
        evidence: settlementJson(evidence)
      } });
      if (prior) {
        const changed = await tx.settlementDecisionHead.updateMany({
          where: { id: prior.id, decisionId: prior.decisionId }, data: { decisionId: created.id }
        });
        if (changed.count !== 1) throw new AppException(409, "settlement_decision_changed", "Reconciliation decision changed concurrently.");
      } else {
        await tx.settlementDecisionHead.create({ data: { periodId: period.id, key: result.key, decisionId: created.id } });
      }
      await this.updateCase(tx, period, result, created.id, context);
      changedCount++;
    }
    const watermark = inputs.sourceWatermark > period.sourceWatermark ? inputs.sourceWatermark : period.sourceWatermark;
    await tx.settlementPeriod.update({ where: { id: period.id }, data: {
      sourceWatermark: watermark, nextReconcileAt: new Date(now.getTime() + periodPollMs),
      status: changedCount && closeMoneyStates.includes(period.status) ? "REOPENED" : period.status
    } });
    const updatedRun = changedCount ? await tx.settlementRun.update({ where: { id: run.id }, data: { changedCount } }) : run;
    const decisions = await tx.settlementDecisionHead.findMany({
      where: { periodId: period.id, decision: { code: { not: "SUPERSEDED" } } }, include: { decision: true },
      orderBy: { key: "asc" }
    });
    return { run: updatedRun, decisions: decisions.map(({ decision }) => decision), statement };
  }

  private async recordReceipts(tx: Tx, result: SettlementDecision): Promise<SettlementDecision> {
    const rows = [...result.rows].sort((left, right) => left.id.localeCompare(right.id));
    const effectiveAt = new Date(rows.reduce((max, row) => Math.max(max, row.effectiveAt.getTime()), -Infinity));
    const byIntent = new Map(result.facts.map((fact) => [fact.intentId, fact]));
    const existing = await tx.merchantSettlementReceipt.findMany({ where: { captureCommandId: { in: [...byIntent.keys()] } } });
    const conflict = existing.some((receipt) => {
      const fact = byIntent.get(receipt.captureCommandId)!;
      return receipt.grossMinor !== fact.grossMinor || receipt.feeMinor !== fact.feeMinor
        || receipt.netMinor !== fact.netMinor || receipt.effectiveAt.getTime() !== effectiveAt.getTime();
    });
    if (conflict) return this.asException(result, "RECEIPT_CONFLICT");
    for (const fact of result.facts) {
      const applied = await this.merchant.recordMerchantSettlementReceipt(tx, {
        captureCommandId: fact.intentId, grossMinor: fact.grossMinor, feeMinor: fact.feeMinor, netMinor: fact.netMinor,
        effectiveAt, statementRowId: rows[0]!.id, statementRowIds: rows.map(({ id }) => id)
      });
      if (applied === "CONFLICT") throw new AppException(409, "settlement_receipt_changed", "Merchant receipt changed during reconciliation.");
    }
    return result;
  }

  private asException(result: SettlementDecision, code: "CUTOFF_MISMATCH" | "RECEIPT_CONFLICT"): SettlementDecision {
    return { ...result, code, caseDue: true, exposureMinor: result.facts.reduce((sum, fact) => sum + fact.grossMinor, 0n) };
  }

  private async updateCase(tx: Tx, period: SettlementPeriod, decision: SettlementDecision, decisionId: string, context?: RequestContext) {
    const key = { periodId: period.id, key: decision.key };
    const current = await tx.settlementExceptionCase.findUnique({ where: { periodId_key: key } });
    if (!current && !decision.caseDue) return;
    const status = cleared(decision.code) ? "CLOSED" : "OPEN";
    const fields = { decisionId, code: decision.code, status, exposureMinor: decision.exposureMinor, dueAt: decision.dueAt };
    const result = await tx.settlementExceptionCase.upsert({
      where: { periodId_key: key },
      update: fields,
      create: { ...key, ...fields, currency: period.currency }
    });
    const action = !current ? "opened" : status === "CLOSED" ? "closed" : current.status === "CLOSED" || current.status === "HELD" ? "reopened" : "updated";
    await this.audit.recordInTransaction(tx, context, {
      actionType: `settlement.case_${action}`, resourceType: "settlement_case", resourceId: result.id,
      metadata: { decisionId, previousDecisionId: current?.decisionId ?? null, code: decision.code, status }
    });
  }
}
