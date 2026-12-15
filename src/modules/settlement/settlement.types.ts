export type SettlementKind = "TRANSFER" | "MERCHANT_CAPTURE" | "MERCHANT_REFUND" | "MERCHANT_PAYOUT";

export interface SettlementScope {
  provider: string;
  kind: SettlementKind;
  currency: string;
  startAt: Date;
  cutoffAt: Date;
}

export interface SettlementSelection {
  intentIds?: string[];
  references?: string[];
  batchKeys?: string[];
}

export interface SettlementFact {
  intentId: string;
  reference: string | null;
  batchKey?: string;
  currency: string;
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  businessAt: Date;
  dispatchReviewAt?: Date;
  phase: "READY" | "UNCERTAIN" | "ACKNOWLEDGED" | "SETTLED" | "REJECTED";
  journalIds: string[];
  providerEventIds: string[];
  ledgerVerified: boolean;
  providerVerified: boolean;
  providerConflict: boolean;
}

export interface StatementLeg {
  id: string;
  externalRowId: string;
  reference: string | null;
  batchKey: string | null;
  currency: string;
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  effectiveAt: Date;
}
