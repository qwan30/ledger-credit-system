import type { Prisma } from "@prisma/client";

import type { SettlementFact, SettlementScope, SettlementSelection } from "@/modules/settlement/settlement.types";
import { expectedCommandPostings, merchantLedgerAccountId } from "./merchant-accounting";

function period(scope: SettlementScope): Prisma.MerchantPaymentCommandWhereInput {
  const window = { gte: scope.startAt, lt: scope.cutoffAt };
  return { currency: scope.currency, OR: [
    { providerEffectiveAt: window },
    { providerEffectiveAt: null, createdAt: window }
  ] };
}

export async function getMerchantSettlementFacts(
  tx: Prisma.TransactionClient,
  scope: SettlementScope,
  selection?: SettlementSelection
): Promise<SettlementFact[]> {
  if (scope.kind === "TRANSFER") return [];
  const selected: Prisma.MerchantPaymentCommandWhereInput[] = [];
  if (selection?.intentIds?.length) selected.push({ id: { in: selection.intentIds } });
  if (selection?.references?.length) selected.push({ reference: { in: selection.references } });
  if (selection && selected.length === 0) return [];
  const commands = await tx.merchantPaymentCommand.findMany({
    where: {
      provider: scope.provider,
      kind: scope.kind,
      ...(selection ? { OR: selected } : period(scope))
    },
    orderBy: { id: "asc" },
    include: {
      order: { select: { merchantActorId: true } },
      observations: {
        include: { _count: { select: { conflicts: true } } },
        orderBy: [{ receivedAt: "asc" }, { id: "asc" }]
      }
    }
  });
  if (commands.length === 0) return [];
  const keys = commands.map((command) => "merchant-command:" + command.id);
  const [dispatches, journalEntries, reportedConflicts] = await Promise.all([
    tx.paymentDispatch.findMany({
      where: { kind: scope.kind, intentId: { in: commands.map(({ id }) => id) } },
      select: { intentId: true, status: true, verificationDeadlineAt: true, updatedAt: true }
    }),
    tx.journalEntry.findMany({
      where: { idempotencyKey: { in: keys } },
      include: { postings: { include: { ledgerAccount: true } } }
    }),
    tx.merchantPaymentObservationConflict.findMany({
      where: { reportedReference: { in: commands.map(({ reference }) => reference) } },
      select: { reportedReference: true }
    })
  ]);
  const states = new Map(dispatches.map((row) => [row.intentId, row]));
  const conflicts = new Set(reportedConflicts.map((row) => row.reportedReference));
  const journalMap = new Map<string, typeof journalEntries>();
  for (const entry of journalEntries) {
    const key = entry.idempotencyKey ?? "";
    const entries = journalMap.get(key) ?? [];
    entries.push(entry);
    journalMap.set(key, entries);
  }

  return commands.map((command): SettlementFact => {
    const journals = journalMap.get("merchant-command:" + command.id) ?? [];
    const journal = journals[0];
    const dispatch = states.get(command.id);
    const phase: SettlementFact["phase"] = command.status === "PENDING"
      ? (dispatch?.status === "READY" ? "READY" : "UNCERTAIN") : command.status;
    const rules = expectedCommandPostings(command);
    const ledgerVerified = command.status === "SETTLED"
      ? journals.length === 1 && journal?.id === command.journalEntryId &&
        journal.sourceOperationType === command.kind &&
        journal.effectiveAt.getTime() === command.providerEffectiveAt?.getTime() &&
        journal.postings.length === rules.length && rules.every((expected) => journal.postings.filter((posting) =>
          posting.ledgerAccountId === merchantLedgerAccountId(expected.category, command.currency, command.order.merchantActorId) &&
          posting.ledgerAccount.category === expected.category &&
          posting.ledgerAccount.currency === command.currency &&
          posting.direction === expected.direction && posting.currency === command.currency &&
          posting.amountMinor === expected.amountMinor
        ).length === 1)
      : journals.length === 0;
    const providerVerified = command.observations.some((observation) =>
      observation.disposition === "APPLIED" && observation.status === command.status &&
      observation.currency === command.currency && observation.amountMinor === command.amountMinor &&
      observation.feeMinor === command.providerFeeMinor &&
      (phase === "ACKNOWLEDGED" || command.providerEffectiveAt?.getTime() === observation.effectiveAt.getTime())
    );
    const providerConflict = conflicts.has(command.reference) ||
      command.observations.some((observation) => observation.disposition === "CONFLICT" || observation._count.conflicts > 0);
    return {
      intentId: command.id,
      reference: command.reference,
      currency: command.currency,
      grossMinor: command.amountMinor,
      feeMinor: command.providerFeeMinor,
      netMinor: command.amountMinor - command.providerFeeMinor,
      businessAt: command.providerEffectiveAt ?? command.createdAt,
      ...(dispatch?.status === "REVIEW" ? { dispatchReviewAt: dispatch.verificationDeadlineAt ?? dispatch.updatedAt } : {}),
      phase,
      journalIds: journals.map(({ id }) => id),
      providerEventIds: command.observations.map(({ id }) => id),
      ledgerVerified,
      providerVerified,
      providerConflict
    };
  });
}
