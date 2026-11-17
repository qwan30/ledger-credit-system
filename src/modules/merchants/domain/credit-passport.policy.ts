import { createHash } from "node:crypto";

import { AppException } from "@/common/errors/app-exception";
import type { Money } from "@/common/money/money";
import type {
  BankTxDirection,
  CreditPassportTier,
  CreditPassportView,
  LedgerEntryCategory,
  MerchantSector,
  TaxThresholdStatus
} from "@/modules/merchants/merchants.types";

export const NHNN_SANDBOX_BADGE =
  "NHNN Sandbox Decree 94/2025 & 382/2026 - Open API + Credit Scoring";

const MIN_CREDIT_SCORE = 300;
const MAX_CREDIT_SCORE = 850;
const ASSUMED_YTD_MONTHS = 10n;
const LIMIT_ROUNDING_UNIT_MINOR = 1_000_000n;

export interface PassportTransactionRecord {
  id: string;
  direction: BankTxDirection;
  amountMinor: bigint;
  category: LedgerEntryCategory;
  label: string;
  note?: string;
}

export interface CreditPassportInput {
  merchantId: string;
  taxCode: string;
  sector: MerchantSector;
  ytdGrossRevenue: Money;
  ytdDeductibleExpense: Money;
  taxReserve: Money;
  recommendedTaxLiability: Money;
  taxStatus: TaxThresholdStatus;
  verifiedQrInflow: Money;
  totalBusinessInflow: Money;
  verifiedQrCount: number;
  triagedBusinessCount: number;
  closedDaysCount: number;
  personalDataHiddenCount: number;
  transactions: readonly PassportTransactionRecord[];
  generatedAt: string;
}

function assertVnd(money: Money, fieldName: string): void {
  if (money.currency !== "VND" || money.isNegative()) {
    throw new AppException(422, "invalid_passport_input", `${fieldName} must be a non-negative VND Money value.`);
  }
}

function clampScore(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function resolveTier(creditScore: number): CreditPassportTier {
  if (creditScore >= 740) {
    return "A_PRIME";
  }

  if (creditScore >= 640) {
    return "B_GROWTH";
  }

  return "C_BUILDING";
}

function computeTaxComplianceScore(
  taxStatus: TaxThresholdStatus,
  taxReserveMinor: bigint,
  recommendedTaxMinor: bigint
): number {
  if (recommendedTaxMinor <= 0n) {
    if (taxStatus === "APPROACHING_1B") {
      if (taxReserveMinor >= 10_000_000n) {
        return 96;
      }

      return clampScore(80 + Number((taxReserveMinor * 16n) / 10_000_000n), 0, 100);
    }

    return clampScore(82 + Math.min(12, Number(taxReserveMinor / 500_000n)), 0, 100);
  }

  const coveragePct = clampScore(Number((taxReserveMinor * 100n) / recommendedTaxMinor), 0, 100);
  return clampScore(65 + Math.trunc((coveragePct * 35) / 100), 0, 100);
}

function computeEligibleUnsecuredLimitMinor(
  netBusinessCashflowMinor: bigint,
  creditScore: number,
  tier: CreditPassportTier
): bigint {
  const monthlyNetCashflowMinor = netBusinessCashflowMinor / ASSUMED_YTD_MONTHS;
  if (monthlyNetCashflowMinor <= 0n) {
    return 0n;
  }

  let rawLimitMinor: bigint;
  if (tier === "A_PRIME") {
    rawLimitMinor =
      monthlyNetCashflowMinor * 9n + BigInt(creditScore - 740) * LIMIT_ROUNDING_UNIT_MINOR;
  } else if (tier === "B_GROWTH") {
    rawLimitMinor =
      monthlyNetCashflowMinor * 6n + BigInt(creditScore - 640) * (LIMIT_ROUNDING_UNIT_MINOR / 2n);
  } else {
    rawLimitMinor = monthlyNetCashflowMinor * 3n;
  }

  return (rawLimitMinor / LIMIT_ROUNDING_UNIT_MINOR) * LIMIT_ROUNDING_UNIT_MINOR;
}

export function computeCreditPassport(input: CreditPassportInput): CreditPassportView {
  assertVnd(input.ytdGrossRevenue, "ytdGrossRevenue");
  assertVnd(input.ytdDeductibleExpense, "ytdDeductibleExpense");
  assertVnd(input.taxReserve, "taxReserve");
  assertVnd(input.recommendedTaxLiability, "recommendedTaxLiability");
  assertVnd(input.verifiedQrInflow, "verifiedQrInflow");
  assertVnd(input.totalBusinessInflow, "totalBusinessInflow");

  const grossMinor = input.ytdGrossRevenue.minorUnits;
  const expenseMinor = input.ytdDeductibleExpense.minorUnits;
  const netBusinessCashflowMinor = grossMinor > expenseMinor ? grossMinor - expenseMinor : 0n;

  const cleanQrRatioPercent =
    input.totalBusinessInflow.minorUnits > 0n
      ? clampScore(
          Number((input.verifiedQrInflow.minorUnits * 100n) / input.totalBusinessInflow.minorUnits),
          0,
          100
        )
      : 0;

  const taxComplianceScore = computeTaxComplianceScore(
    input.taxStatus,
    input.taxReserve.minorUnits,
    input.recommendedTaxLiability.minorUnits
  );

  const marginBps =
    grossMinor > 0n ? Number((netBusinessCashflowMinor * 10_000n) / grossMinor) : 0;
  const marginComponent = Math.min(55, Math.trunc(marginBps / 70));
  const volumeComponent = Math.min(30, Number(grossMinor / 35_000_000n));
  const cadenceComponent = Math.min(
    15,
    Math.trunc(input.verifiedQrCount / 2) + input.triagedBusinessCount + input.closedDaysCount * 2
  );
  const cashflowConsistencyScore = clampScore(
    marginComponent + volumeComponent + cadenceComponent,
    0,
    100
  );

  const qrPoints = Math.trunc((cleanQrRatioPercent * 175) / 100);
  const taxPoints = Math.trunc((taxComplianceScore * 160) / 100);
  const cashflowPoints = Math.trunc((cashflowConsistencyScore * 180) / 100);
  const activityPoints = Math.min(
    35,
    input.verifiedQrCount + input.triagedBusinessCount * 2 + input.closedDaysCount * 4
  );

  const creditScore = clampScore(
    MIN_CREDIT_SCORE + qrPoints + taxPoints + cashflowPoints + activityPoints,
    MIN_CREDIT_SCORE,
    MAX_CREDIT_SCORE
  );
  const tier = resolveTier(creditScore);
  const eligibleUnsecuredLimitMinor = computeEligibleUnsecuredLimitMinor(
    netBusinessCashflowMinor,
    creditScore,
    tier
  );

  const businessOnlyDigestRows = input.transactions
    .filter((tx) => tx.category !== "PERSONAL")
    .map((tx) => ({
      id: tx.id,
      direction: tx.direction,
      amountMinor: tx.amountMinor.toString(),
      category: tx.category
    }));

  const canonicalBusinessProofPayload = JSON.stringify({
    schema: "vn.nhnn.sandbox.credit-passport.v2026",
    merchantId: input.merchantId,
    taxCode: input.taxCode,
    sector: input.sector,
    ytdGrossRevenueMinor: grossMinor.toString(),
    ytdDeductibleExpenseMinor: expenseMinor.toString(),
    taxReserveMinor: input.taxReserve.minorUnits.toString(),
    recommendedTaxLiabilityMinor: input.recommendedTaxLiability.minorUnits.toString(),
    cleanQrRatioPercent,
    taxComplianceScore,
    cashflowConsistencyScore,
    creditScore,
    tier,
    eligibleUnsecuredLimitMinor: eligibleUnsecuredLimitMinor.toString(),
    businessLedgerDigest: businessOnlyDigestRows
  });

  const sha256ProofHash = createHash("sha256")
    .update(canonicalBusinessProofPayload, "utf8")
    .digest("hex");

  return {
    creditScore,
    tier,
    eligibleUnsecuredLimitMinor: eligibleUnsecuredLimitMinor.toString(),
    cleanQrRatioPercent,
    taxComplianceScore,
    cashflowConsistencyScore,
    personalDataHiddenCount: input.personalDataHiddenCount,
    sha256ProofHash,
    sandboxBadge: NHNN_SANDBOX_BADGE,
    generatedAt: input.generatedAt
  };
}
