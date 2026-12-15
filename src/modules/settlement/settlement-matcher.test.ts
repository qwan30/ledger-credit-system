import { describe, expect, it } from "vitest";

import { matchSettlement, type SettlementFact, type StatementLeg } from "./settlement-matcher";

const now = new Date("2026-12-11T05:00:00Z");
const businessAt = new Date("2026-12-10T10:00:00Z");

function fact(grossMinor: bigint, overrides: Partial<SettlementFact> = {}): SettlementFact {
  return {
    intentId: "intent-1", reference: "ref-1", currency: "VND", grossMinor, feeMinor: 0n, netMinor: grossMinor,
    businessAt, phase: "SETTLED", ledgerVerified: true, providerVerified: true, providerConflict: false,
    journalIds: ["journal-1"], providerEventIds: ["event-1"], ...overrides
  };
}

function row(grossMinor: bigint, overrides: Partial<StatementLeg> = {}): StatementLeg {
  return {
    id: "row-1", externalRowId: "external-row-1", reference: "ref-1", batchKey: null, currency: "VND",
    grossMinor, feeMinor: 0n, netMinor: grossMinor, effectiveAt: businessAt, ...overrides
  };
}

describe("three-source settlement decisions", () => {
  it("flags both mismatches when their combined totals are equal", () => {
    const decisions = matchSettlement(
      [fact(100_000n), fact(200_000n, { intentId: "intent-2", reference: "ref-2" })],
      [row(110_000n), row(190_000n, { id: "row-2", externalRowId: "external-row-2", reference: "ref-2" })],
      now
    );
    expect(decisions.map(({ code, exposureMinor }) => [code, exposureMinor])).toEqual([
      ["AMOUNT_MISMATCH", 10_000n], ["AMOUNT_MISMATCH", 10_000n]
    ]);
  });

  it("uses an unambiguous declared batch and keeps exact row checks when both sides give IDs", () => {
    const facts = [fact(100_000n, { batchKey: "batch" }), fact(200_000n, { batchKey: "batch", intentId: "intent-2", reference: "ref-2" })];
    expect(matchSettlement(facts, [row(300_000n, { batchKey: "batch", reference: null })], now)[0]?.code).toBe("MATCHED");
    expect(matchSettlement(facts, [
      row(110_000n, { batchKey: "batch" }), row(190_000n, { batchKey: "batch", id: "row-2", reference: "ref-2" })
    ], now).map(({ code }) => code)).toEqual(["AMOUNT_MISMATCH", "AMOUNT_MISMATCH"]);
  });

  it("separates dispatch certainty, acknowledgement and statement status", () => {
    const decisions = matchSettlement([
      fact(100n, { phase: "READY", providerVerified: false }),
      fact(200n, { phase: "UNCERTAIN", providerVerified: false, intentId: "intent-2", reference: "ref-2" }),
      fact(300n, { phase: "ACKNOWLEDGED", providerVerified: false, intentId: "intent-3", reference: "ref-3" }),
      fact(400n, { intentId: "intent-4", reference: "ref-4" })
    ], [], now);
    expect(decisions.map(({ code }) => code)).toEqual([
      "AWAITING_FIRST_SEND", "SUBMISSION_UNCERTAIN", "AWAITING_FINAL", "MISSING_STATEMENT"
    ]);
    expect(decisions.every(({ caseDue }) => caseDue)).toBe(true);
  });

  it("requires valid journals and monetary provider evidence even for a matching statement", () => {
    expect(matchSettlement([fact(100n, { ledgerVerified: false })], [row(100n)], now)[0]?.code).toBe("LEDGER_MISMATCH");
    expect(matchSettlement([fact(100n, { providerVerified: false })], [row(100n)], now)[0]?.code).toBe("MISSING_PROVIDER");
    expect(matchSettlement([fact(100n, { providerConflict: true })], [row(100n)], now)[0]?.code).toBe("PROVIDER_CONFLICT");
    expect(matchSettlement([fact(100n)], [row(100n, { currency: "USD" })], now)[0]?.code).toBe("CURRENCY_MISMATCH");
  });

  it("opens a case when dispatch has exhausted verification before the normal settlement SLA", () => {
    const reviewAt = new Date(now.getTime() - 1_000);
    expect(matchSettlement([fact(100n, {
      phase: "UNCERTAIN", businessAt: new Date(now.getTime() - 120_000), providerVerified: false,
      dispatchReviewAt: reviewAt
    })], [], now)[0]).toMatchObject({
      code: "SUBMISSION_UNCERTAIN", dueAt: reviewAt, caseDue: true, exposureMinor: 100n
    });
  });
});
