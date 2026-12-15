import type { Prisma } from "@prisma/client";

import type { SettlementFact, SettlementScope, SettlementSelection } from "./settlement.types";

const posting = {
  id: true, ledgerAccountId: true, amountMinor: true, currency: true, direction: true,
  ledgerAccount: { select: { category: true, accountId: true } }
} satisfies Prisma.PostingSelect;

const transferFactsInclude = {
  journalEntries: {
    select: { id: true, effectKey: true, sourceOperationType: true, postings: { select: posting, orderBy: { id: "asc" } } },
    orderBy: { id: "asc" }
  },
  externalEvents: {
    select: { id: true, provider: true, eventType: true, amountMinor: true, currency: true, effectiveAt: true,
      payload: true, processedAt: true, createdAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }]
  }
} satisfies Prisma.TransferRequestInclude;

type TransferEvidence = Prisma.TransferRequestGetPayload<{ include: typeof transferFactsInclude }>;
type Journal = TransferEvidence["journalEntries"][number];

function checks(transfer: TransferEvidence, journal: Journal | undefined, effect: string, debit: string, credit: string, clearingId?: string) {
  if (!journal || journal.postings.length !== 2) return false;
  if (journal.effectKey && journal.effectKey !== `transfer:${transfer.id}:${effect}`) return false;
  if (effect === "settled" && !journal.effectKey) return false;
  return journal.postings.every((leg) => {
    const category = leg.direction === "DEBIT" ? debit : credit;
    return leg.amountMinor === transfer.amountMinor && leg.currency === transfer.currency && leg.ledgerAccount.category === category
      && (category !== "CUSTOMER" || leg.ledgerAccount.accountId === transfer.sourceAccountId)
      && (category !== "CLEARING" || !clearingId || leg.ledgerAccountId === clearingId)
      && (category === "CUSTOMER" || leg.ledgerAccount.accountId === null);
  }) && journal.postings.some((leg) => leg.direction === "DEBIT") && journal.postings.some((leg) => leg.direction === "CREDIT");
}

function ledgerVerified(transfer: TransferEvidence, phase: SettlementFact["phase"], monetaryTerminal: boolean) {
  const find = (operation: string) => transfer.journalEntries.find((entry) => entry.sourceOperationType === operation);
  const initial = find("INTERBANK_TRANSFER_INITIATED");
  if (!checks(transfer, initial, "initiated", "CUSTOMER", "CLEARING")) return false;
  const clearingId = initial!.postings.find((leg) => leg.direction === "CREDIT")?.ledgerAccountId;
  if (phase === "REJECTED") return transfer.journalEntries.length === 2
    && checks(transfer, find("INTERBANK_TRANSFER_COMPENSATION"), "compensation", "CLEARING", "CUSTOMER", clearingId);
  if (phase === "SETTLED" && monetaryTerminal) return transfer.journalEntries.length === 2
    && checks(transfer, find("INTERBANK_TRANSFER_SETTLED"), "settled", "CLEARING", "EXTERNAL_SETTLEMENT", clearingId);
  return transfer.journalEntries.length === 1;
}

export async function getTransferSettlementFacts(
  tx: Prisma.TransactionClient,
  scope: SettlementScope,
  selection?: SettlementSelection
): Promise<SettlementFact[]> {
  const dateWindow = { gte: scope.startAt, lt: scope.cutoffAt };
  const refs = selection?.references ?? [];
  const ids = selection?.intentIds ?? [];
  const scoped = {
    currency: scope.currency,
    OR: [
      { settledAt: dateWindow },
      { settledAt: null, createdAt: dateWindow },
      { externalEvents: { some: { provider: scope.provider, effectiveAt: dateWindow, eventType: { in: ["SETTLED", "FAILED"] } } } }
    ]
  } satisfies Prisma.TransferRequestWhereInput;
  const transfers = await tx.transferRequest.findMany({
    where: {
      transferType: "INTERBANK",
      AND: [
        scope.provider === "simulator"
          ? { OR: [{ externalRailProvider: scope.provider }, { externalRailProvider: null }] }
          : { externalRailProvider: scope.provider },
        { OR: [scoped, { externalReference: { in: refs } }] },
        ...(selection ? [{ OR: [{ id: { in: ids } }, { externalReference: { in: refs } }] }] : [])
      ]
    },
    include: transferFactsInclude,
    orderBy: { id: "asc" }
  });
  const intentIds = transfers.map(({ id }) => id);
  const [dispatches, conflicts] = await Promise.all([
    tx.paymentDispatch.findMany({ where: { intentId: { in: intentIds }, kind: "TRANSFER" } }),
    tx.providerEventConflict.findMany({
      where: { provider: scope.provider, OR: [{ intentId: { in: intentIds } }, { existingIntentId: { in: intentIds } }] }
    })
  ]);
  const dispatchByIntent = new Map(dispatches.map((dispatch) => [dispatch.intentId, dispatch]));
  const conflictByIntent = new Map<string, string[]>();
  for (const conflict of conflicts) {
    for (const id of new Set([conflict.intentId, conflict.existingIntentId])) {
      conflictByIntent.set(id, [...(conflictByIntent.get(id) ?? []), conflict.id]);
    }
  }

  return transfers.map((transfer) => {
    const conflictIds = conflictByIntent.get(transfer.id) ?? [];
    const events = transfer.externalEvents.filter((event) => event.provider === scope.provider && event.processedAt
      && ["ACKNOWLEDGED", "SETTLED", "FAILED"].includes(event.eventType));
    const success = events.filter((event) => event.eventType === "SETTLED");
    const rejection = events.filter((event) => event.eventType === "FAILED");
    const ack = events.some((event) => event.eventType === "ACKNOWLEDGED");
    const dispatch = dispatchByIntent.get(transfer.id);
    let phase: SettlementFact["phase"] = "UNCERTAIN";
    if (transfer.status === "SETTLED") phase = "SETTLED";
    else if (transfer.status === "COMPENSATED" || transfer.status === "FAILED") phase = "REJECTED";
    else if (ack || dispatch?.status === "ACKNOWLEDGED") phase = "ACKNOWLEDGED";
    else if (dispatch?.status === "READY" && !dispatch.firstSendAt) phase = "READY";
    const terminal = phase === "SETTLED" ? success : phase === "REJECTED" ? rejection : [];
    const verified = terminal.find((event) => event.effectiveAt && event.amountMinor === transfer.amountMinor && event.currency === transfer.currency);
    const badAmount = terminal.some((event) => event.amountMinor !== null && event.currency !== null
      && (event.amountMinor !== transfer.amountMinor || event.currency !== transfer.currency));
    const providerConflict = conflictIds.length > 0 || (success.length > 0 && rejection.length > 0) || badAmount
      || (phase === "REJECTED" && success.length > 0) || (phase === "SETTLED" && rejection.length > 0);
    const batchKeys = new Set(terminal.flatMap((event) => {
      const payload = event.payload;
      return payload && !Array.isArray(payload) && typeof payload === "object" && typeof payload.batchKey === "string"
        ? [payload.batchKey] : [];
    }));
    return {
      intentId: transfer.id, reference: transfer.externalReference, currency: transfer.currency,
      ...(batchKeys.size === 1 ? { batchKey: [...batchKeys][0]! } : {}),
      grossMinor: transfer.amountMinor, feeMinor: 0n, netMinor: transfer.amountMinor,
      businessAt: verified?.effectiveAt ?? transfer.settledAt ?? transfer.createdAt, phase,
      ...(dispatch?.status === "REVIEW" ? { dispatchReviewAt: dispatch.verificationDeadlineAt ?? dispatch.updatedAt } : {}),
      journalIds: transfer.journalEntries.map(({ id }) => id), providerEventIds: [...events.map(({ id }) => id), ...conflictIds],
      ledgerVerified: ledgerVerified(transfer, phase, !!verified), providerVerified: !!verified,
      providerConflict: providerConflict || batchKeys.size > 1
    };
  });
}
