import type { SettlementFact, StatementLeg } from "./settlement.types";

export type { SettlementFact, StatementLeg } from "./settlement.types";
export const settlementRuleVersion = "2026-12-payment-integrity.1";
export const pendingSlaMs = 15 * 60 * 1000;

type DecisionCode =
  | "MATCHED" | "CLEARED_REJECTION" | "MISSING_IDENTIFIER" | "MISSING_LEDGER" | "AMBIGUOUS"
  | "LEDGER_MISMATCH" | "MISSING_PROVIDER" | "PROVIDER_CONFLICT" | "CURRENCY_MISMATCH" | "AMOUNT_MISMATCH"
  | "AWAITING_FIRST_SEND" | "SUBMISSION_UNCERTAIN" | "AWAITING_FINAL" | "MISSING_STATEMENT"
  | "RECEIPT_CONFLICT" | "CUTOFF_MISMATCH" | "SUPERSEDED";

export interface SettlementDecision {
  key: string;
  code: DecisionCode;
  caseDue: boolean;
  dueAt: Date;
  exposureMinor: bigint;
  facts: SettlementFact[];
  rows: StatementLeg[];
}

type Group = { key: string; facts: SettlementFact[]; rows: StatementLeg[] };

function groupByEvidence(facts: SettlementFact[], rows: StatementLeg[]) {
  const groups = new Map<string, Group>();
  const batchesByReference = new Map<string, Set<string>>();
  for (const item of [...facts, ...rows]) {
    if (!item.reference || !item.batchKey) continue;
    const batches = batchesByReference.get(item.reference) ?? new Set();
    batches.add(item.batchKey);
    batchesByReference.set(item.reference, batches);
  }
  function group(item: { reference: string | null; batchKey?: string | null }, fallback: string) {
    const batches = item.reference ? batchesByReference.get(item.reference) : undefined;
    const batch = batches?.size === 1 ? [...batches][0] : !batches ? item.batchKey : undefined;
    const key = batch ? `batch:${batch}` : item.reference ? `reference:${item.reference}` : fallback;
    const current = groups.get(key) ?? { key, facts: [], rows: [] };
    groups.set(key, current);
    return current;
  }
  for (const fact of facts) group(fact, `intent:${fact.intentId}`).facts.push(fact);
  for (const row of rows) group(row, `row:${row.externalRowId}`).rows.push(row);
  return [...groups.values()].flatMap(splitExactBatch);
}

function splitExactBatch(group: Group): Group[] {
  if (!group.key.startsWith("batch:") || group.facts.length < 2 || group.facts.length !== group.rows.length) return [group];
  const rowsByReference = new Map(group.rows.map((row) => [row.reference, row]));
  const factReferences = new Set(group.facts.map((fact) => fact.reference));
  const exact = group.facts.length === rowsByReference.size && group.facts.length === factReferences.size
    && group.facts.every((fact) => fact.reference && rowsByReference.has(fact.reference));
  if (!exact) return [group];
  return group.facts.map((fact) => ({
    key: `reference:${fact.reference}`, facts: [fact], rows: [rowsByReference.get(fact.reference)!]
  }));
}

const pendingCodes = new Set<DecisionCode>([
  "AWAITING_FIRST_SEND", "SUBMISSION_UNCERTAIN", "AWAITING_FINAL", "MISSING_PROVIDER", "MISSING_STATEMENT"
]);

const phaseCodes = { READY: "AWAITING_FIRST_SEND", UNCERTAIN: "SUBMISSION_UNCERTAIN", ACKNOWLEDGED: "AWAITING_FINAL" } as const;

function money(items: readonly { grossMinor: bigint; feeMinor: bigint; netMinor: bigint }[]) {
  return items.reduce((totals, item) => ({
    grossMinor: totals.grossMinor + item.grossMinor,
    feeMinor: totals.feeMinor + item.feeMinor,
    netMinor: totals.netMinor + item.netMinor
  }), { grossMinor: 0n, feeMinor: 0n, netMinor: 0n });
}

function difference(left: bigint, right: bigint) {
  return left >= right ? left - right : right - left;
}

export function cleared(code: string) {
  return ["MATCHED", "CLEARED_REJECTION", "SUPERSEDED"].includes(code);
}

function classify({ key, facts, rows }: Group, expected: ReturnType<typeof money>, actual: ReturnType<typeof money>): DecisionCode {
  if (key.startsWith("intent:") || key.startsWith("row:")) return "MISSING_IDENTIFIER";
  const batch = key.startsWith("batch:");
  const assignedBatches = new Set([...facts, ...rows].map((item) => item.batchKey).filter(Boolean));
  const repeatedUnbatchedKey = !batch && (facts.length > 1 || rows.length > 1);
  const manyToManyBatch = batch && facts.length > 1 && rows.length > 1;
  const references = new Set(facts.map((fact) => fact.reference).filter(Boolean));
  const incompatibleRowReference = batch && rows.some((row) => row.reference && !references.has(row.reference));
  if (assignedBatches.size > 1 || repeatedUnbatchedKey || manyToManyBatch || (facts.length > 0 && incompatibleRowReference)) return "AMBIGUOUS";
  if (!facts.length) return "MISSING_LEDGER";
  if (facts.some((fact) => fact.providerConflict)) return "PROVIDER_CONFLICT";
  if (facts.some((fact) => !fact.ledgerVerified)) return "LEDGER_MISMATCH";
  if (new Set([...facts, ...rows].map((item) => item.currency)).size > 1) return "CURRENCY_MISMATCH";
  if (facts.some((fact) => fact.phase === "REJECTED")) {
    if (rows.length || facts.some((fact) => fact.phase !== "REJECTED")) return "PROVIDER_CONFLICT";
    return facts.every((fact) => fact.providerVerified) ? "CLEARED_REJECTION" : "MISSING_PROVIDER";
  }
  const unresolved = facts.find((fact) => fact.phase !== "SETTLED");
  if (unresolved && unresolved.phase !== "REJECTED" && unresolved.phase !== "SETTLED") {
    return rows.length ? "MISSING_PROVIDER" : phaseCodes[unresolved.phase];
  }
  if (facts.some((fact) => !fact.providerVerified)) return "MISSING_PROVIDER";
  if (!rows.length) return "MISSING_STATEMENT";
  if (expected.grossMinor !== actual.grossMinor || expected.feeMinor !== actual.feeMinor || expected.netMinor !== actual.netMinor) return "AMOUNT_MISMATCH";
  return "MATCHED";
}

export function matchSettlement(facts: SettlementFact[], rows: StatementLeg[], now: Date, settlementCurrency?: string): SettlementDecision[] {
  return groupByEvidence(facts, rows).map((group) => {
    const expected = money(group.facts);
    const actual = money(group.rows);
    const code = classify(group, expected, actual);
    const times = [...group.facts.map((fact) => fact.businessAt.getTime()), ...group.rows.map((row) => row.effectiveAt.getTime())];
    const ageDeadline = times.reduce((earliest, time) => Math.min(earliest, time), Infinity) + pendingSlaMs;
    const dispatchReviews = group.facts.flatMap((fact) => fact.dispatchReviewAt ? [fact.dispatchReviewAt.getTime()] : []);
    const dueAt = new Date(Math.min(ageDeadline, ...dispatchReviews));
    const caseDue = !cleared(code) && (!pendingCodes.has(code) || dispatchReviews.length > 0 || now >= dueAt);
    const scopedFacts = group.facts.filter((fact) => !settlementCurrency || fact.currency === settlementCurrency);
    const scopedRows = group.rows.filter((row) => !settlementCurrency || row.currency === settlementCurrency);
    const exposureMinor = code === "AMOUNT_MISMATCH"
      ? [difference(expected.grossMinor, actual.grossMinor), difference(expected.feeMinor, actual.feeMinor),
          difference(expected.netMinor, actual.netMinor)].reduce((max, value) => max > value ? max : value, 0n)
      : money(scopedFacts.length ? scopedFacts : scopedRows).grossMinor;
    return { ...group, dueAt, code, caseDue, exposureMinor: cleared(code) ? 0n : exposureMinor };
  });
}
