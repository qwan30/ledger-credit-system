import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import { AppException } from "@/common/errors/app-exception";
import { PrismaService } from "@/common/prisma/prisma.service";
import type { TimelineQuery } from "./settlement.schemas";
import { ordered } from "./settlement-serialization";

const evidenceLimit = 50;
const journalEvidence = {
  id: true, sourceOperationType: true, effectiveAt: true, createdAt: true, effectKey: true,
  postings: {
    select: { id: true, amountMinor: true, currency: true, direction: true, ledgerAccountId: true,
      ledgerAccount: { select: { category: true } } },
    orderBy: { id: "asc" }
  }
} satisfies Prisma.JournalEntrySelect;

function nextDispatchAction(status: string, leaseExpiresAt: Date | null, businessStatus: string, acknowledged = false) {
  if (["FAILED", "COMPENSATED", "REJECTED"].includes(businessStatus)) return "CHECK_REVERSAL_EVIDENCE";
  if (["SETTLED", "FINAL"].includes(businessStatus) || status === "FINAL") return "CHECK_STATEMENT";
  if (leaseExpiresAt && leaseExpiresAt.getTime() > Date.now()) return "WAIT_ACTIVE_LEASE";
  if (status === "READY") return "AWAIT_FIRST_SEND";
  if (status === "ACKNOWLEDGED" || acknowledged) return "QUERY_FINAL_OUTCOME";
  return "VERIFY_PROVIDER_RECEIPT";
}

@Injectable()
export class SettlementTimelineService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  dispatchReview() {
    return this.prisma.$queryRaw<Array<{
      intentId: string; kind: string; provider: string; reference: string; amountMinor: bigint;
      currency: string; reason: string | null; dueAt: Date | null;
    }>>`
      SELECT d."intentId", d.kind, d.provider, d.reference,
             COALESCE(t."amountMinor", c."amountMinor") AS "amountMinor",
             COALESCE(t.currency, c.currency) AS currency, d."lastError" AS reason,
             d."verificationDeadlineAt" AS "dueAt"
      FROM payment_dispatch d
      LEFT JOIN transfer_request t ON d.kind = 'TRANSFER' AND t.id = d."intentId"
      LEFT JOIN merchant_payment_command c ON d.kind = c.kind::text AND c.id = d."intentId"
      WHERE d.status = 'REVIEW' AND (t.id IS NOT NULL OR c.id IS NOT NULL)
      ORDER BY d."verificationDeadlineAt" ASC NULLS FIRST, d.id
      LIMIT 100
    `;
  }

  get(query: TimelineQuery) {
    return this.prisma.$transaction(async (tx) => {
      const rowWhere = query.statementRowId ? { id: query.statementRowId }
        : query.batchKey ? { batchKey: query.batchKey }
        : query.providerReference ? { reference: query.providerReference } : null;
      const decisionWhere = query.intentId ? { intentIds: { has: query.intentId } }
        : query.statementRowId ? { statementRowIds: { has: query.statementRowId } }
        : query.batchKey ? { batchKeys: { has: query.batchKey } }
        : { references: { has: query.providerReference ?? null } };
      const [directRows, decisions] = await Promise.all([
        rowWhere ? tx.settlementRow.findMany({ where: rowWhere, take: evidenceLimit, orderBy: { effectiveAt: "desc" } }) : [],
        tx.settlementDecisionVersion.findMany({
          where: decisionWhere, take: evidenceLimit, orderBy: { createdAt: "desc" },
          include: { currentHead: { select: { periodId: true } }, run: { select: { periodId: true, statementId: true, rulesVersion: true } } }
        })
      ]);
      const intentIds = ordered([query.intentId, ...decisions.flatMap((decision) => decision.intentIds)]);
      const references = ordered([query.providerReference, ...directRows.map(({ reference }) => reference)]);
      const statementRowIds = ordered([...directRows.map(({ id }) => id), ...decisions.flatMap((decision) => decision.statementRowIds)]);
      const [transfers, merchant, dispatch, rows] = await Promise.all([
        tx.transferRequest.findMany({
          where: { transferType: "INTERBANK", OR: [{ id: { in: intentIds } }, { externalReference: { in: references } }] },
          orderBy: { createdAt: "desc" }, take: evidenceLimit,
          select: {
            id: true, status: true, externalRailProvider: true, externalReference: true, createdAt: true, amountMinor: true, currency: true,
            journalEntries: { select: journalEvidence, take: evidenceLimit, orderBy: { createdAt: "desc" } },
            externalEvents: { take: evidenceLimit, orderBy: { createdAt: "desc" }, select: {
              id: true, providerEventId: true, eventType: true, source: true, effectiveAt: true, amountMinor: true,
              currency: true, createdAt: true, processedAt: true
            } }
          }
        }),
        tx.merchantPaymentCommand.findMany({
          where: { OR: [{ id: { in: intentIds } }, { reference: { in: references } }] },
          orderBy: { createdAt: "desc" }, take: evidenceLimit,
          select: {
            id: true, kind: true, status: true, provider: true, reference: true, createdAt: true, amountMinor: true, currency: true,
            orderId: true, journalEntry: { select: journalEvidence }, settlementReceipt: { select: { journalEntry: { select: journalEvidence } } },
            observations: { take: evidenceLimit, orderBy: { receivedAt: "desc" }, select: {
              id: true, eventId: true, status: true, source: true, effectiveAt: true, amountMinor: true, feeMinor: true, currency: true,
              disposition: true, receivedAt: true, processedAt: true
            } }
          }
        }),
        tx.paymentDispatch.findMany({
          where: { OR: [{ intentId: { in: intentIds } }, { reference: { in: references } }] },
          take: evidenceLimit, orderBy: { createdAt: "desc" },
          include: { attempts: { take: evidenceLimit, orderBy: [{ startedAt: "desc" }, { id: "desc" }] } }
        }),
        tx.settlementRow.findMany({
          where: { id: { in: statementRowIds } }, take: evidenceLimit, orderBy: { effectiveAt: "desc" },
          include: { statement: { select: { id: true, periodId: true, revision: true, sourceFileId: true, checksum: true, createdAt: true } } }
        })
      ]);
      if (!transfers.length && !merchant.length && !rows.length && !dispatch.length) {
        throw new AppException(404, "settlement_timeline_not_found", "No settlement evidence was found for this identifier.");
      }

      const dispatchByIntent = new Map(dispatch.map((work) => [work.intentId, work]));
      const intents = [
        ...transfers.map(({ externalRailProvider, externalReference, externalEvents, journalEntries, ...transfer }) => ({
          ...transfer, kind: "TRANSFER", reference: externalReference, provider: externalRailProvider,
          providerEvents: externalEvents, journals: journalEntries
        })),
        ...merchant.map(({ observations, journalEntry, settlementReceipt, ...command }) => ({
          ...command, providerEvents: observations, journals: [journalEntry, settlementReceipt?.journalEntry].filter((journal) => !!journal)
        }))
      ].map((intent) => {
        const work = dispatchByIntent.get(intent.id);
        const ack = intent.providerEvents.some((event) =>
          ("eventType" in event ? event.eventType : event.status) === "ACKNOWLEDGED" && !!event.processedAt
        );
        return {
          ...intent, dispatch: work ?? null,
          nextAction: nextDispatchAction(work?.status ?? "UNKNOWN", work?.leaseExpiresAt ?? null, intent.status, ack),
          hasAcknowledgement: ack
        };
      });
      const timeline = [
        ...intents.flatMap((intent) => [
          { id: intent.id, intentId: intent.id, at: intent.createdAt, event: "INTENT_RECORDED" },
          ...intent.journals.map((journal) => ({
            id: journal.id, intentId: intent.id, at: journal.createdAt, event: journal.sourceOperationType
          })),
          ...intent.providerEvents.map((event) => "eventType" in event
            ? { id: event.id, intentId: intent.id, at: event.createdAt,
                event: event.eventType === "SUBMITTED" ? "LOCAL_INTENT_SAVED" : event.eventType }
            : { id: event.id, intentId: intent.id, at: event.receivedAt, event: event.status }),
          ...(intent.dispatch?.attempts.flatMap((attempt) => [
            { id: attempt.id, intentId: intent.id, at: attempt.startedAt, event: `CLAIM_${attempt.action}` },
            ...(attempt.completedAt ? [{ id: attempt.id, intentId: intent.id, at: attempt.completedAt, event: attempt.result ?? "ATTEMPT_COMPLETED" }] : [])
          ]) ?? [])
        ]),
        ...rows.map((row) => ({ id: row.id, intentId: null, at: row.statement.createdAt, event: "STATEMENT_ROW_IMPORTED" })),
        ...decisions.map((decision) => ({ id: decision.id, intentId: decision.intentIds[0] ?? null, at: decision.createdAt, event: decision.code }))
      ].sort((left, right) => left.at.getTime() - right.at.getTime() || left.id.localeCompare(right.id));
      return { intents, decisions, rows, timeline, evidenceLimit };
    }, { isolationLevel: "RepeatableRead" });
  }
}
