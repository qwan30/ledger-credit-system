import { AppException } from "@/common/errors/app-exception";
import { Money } from "@/common/money/money";
import type {
  MerchantSector,
  MerchantTaxView,
  TaxRecommendedMethod,
  TaxThresholdStatus
} from "@/modules/merchants/merchants.types";

export const TAX_EXEMPT_THRESHOLD_VND_MINOR = 1_000_000_000n;
export const APPROACHING_THRESHOLD_VND_MINOR = 900_000_000n;
export const NET_INCOME_PIT_RATE_BPS = 1_500;
const BPS_DENOMINATOR = 10_000n;

export const SECTOR_TAX_RATES: Record<MerchantSector, { vatRateBps: number; pitRateBps: number }> = {
  RETAIL_GOODS: { vatRateBps: 100, pitRateBps: 50 },
  FNB_MANUFACTURING: { vatRateBps: 300, pitRateBps: 150 },
  SERVICES: { vatRateBps: 500, pitRateBps: 200 },
  PROPERTY_LEASING: { vatRateBps: 500, pitRateBps: 500 }
};

export interface VietnamTaxEvaluationInput {
  sector: MerchantSector;
  ytdGrossRevenue: Money;
  ytdDeductibleExpense: Money;
}

export interface VietnamTaxEvaluation {
  status: TaxThresholdStatus;
  threshold: Money;
  ytdGrossRevenue: Money;
  ytdDeductibleExpense: Money;
  vatRateBps: number;
  pitRateBps: number;
  method1Vat: Money;
  method1Pit: Money;
  method1Total: Money;
  method2Vat: Money;
  method2Pit: Money;
  method2Total: Money;
  recommendedMethod: TaxRecommendedMethod;
  recommendedTotalTax: Money;
  legalTaxSaved: Money;
  toView(): MerchantTaxView;
}

export interface MarginalTaxReserveInput {
  sector: MerchantSector;
  previousYtdGrossRevenue: Money;
  ytdDeductibleExpense: Money;
  inflowAmount: Money;
}

function assertNonNegativeVnd(money: Money, fieldName: string): void {
  if (money.currency !== "VND" || money.isNegative()) {
    throw new AppException(422, "invalid_tax_input", `${fieldName} must be a non-negative VND Money value.`);
  }
}

function classifyThresholdStatus(grossMinor: bigint): TaxThresholdStatus {
  if (grossMinor < APPROACHING_THRESHOLD_VND_MINOR) {
    return "EXEMPT_UNDER_1B";
  }

  if (grossMinor <= TAX_EXEMPT_THRESHOLD_VND_MINOR) {
    return "APPROACHING_1B";
  }

  return "TAXABLE_OVER_1B";
}

export function evaluateVietnamTax2026(input: VietnamTaxEvaluationInput): VietnamTaxEvaluation {
  assertNonNegativeVnd(input.ytdGrossRevenue, "ytdGrossRevenue");
  assertNonNegativeVnd(input.ytdDeductibleExpense, "ytdDeductibleExpense");

  const rates = SECTOR_TAX_RATES[input.sector];
  const grossMinor = input.ytdGrossRevenue.minorUnits;
  const expenseMinor = input.ytdDeductibleExpense.minorUnits;
  const threshold = Money.vnd(TAX_EXEMPT_THRESHOLD_VND_MINOR);
  const status = classifyThresholdStatus(grossMinor);

  let method1VatMinor = 0n;
  let method1PitMinor = 0n;
  let method2VatMinor = 0n;
  let method2PitMinor = 0n;
  let recommendedMethod: TaxRecommendedMethod = "EXEMPT";

  if (grossMinor > TAX_EXEMPT_THRESHOLD_VND_MINOR) {
    const sharedVatMinor = (grossMinor * BigInt(rates.vatRateBps)) / BPS_DENOMINATOR;
    const excessRevenueMinor = grossMinor - TAX_EXEMPT_THRESHOLD_VND_MINOR;
    const netIncomeMinor = grossMinor > expenseMinor ? grossMinor - expenseMinor : 0n;

    method1VatMinor = sharedVatMinor;
    method1PitMinor = (excessRevenueMinor * BigInt(rates.pitRateBps)) / BPS_DENOMINATOR;

    method2VatMinor = sharedVatMinor;
    method2PitMinor = (netIncomeMinor * BigInt(NET_INCOME_PIT_RATE_BPS)) / BPS_DENOMINATOR;

    const method1TotalMinor = method1VatMinor + method1PitMinor;
    const method2TotalMinor = method2VatMinor + method2PitMinor;
    recommendedMethod = method1TotalMinor <= method2TotalMinor ? "REVENUE_RATIO" : "NET_INCOME_DEDUCTION";
  }

  const method1TotalMinor = method1VatMinor + method1PitMinor;
  const method2TotalMinor = method2VatMinor + method2PitMinor;
  const recommendedTotalMinor =
    recommendedMethod === "EXEMPT"
      ? 0n
      : recommendedMethod === "REVENUE_RATIO"
        ? method1TotalMinor
        : method2TotalMinor;
  const legalTaxSavedMinor =
    method1TotalMinor >= method2TotalMinor
      ? method1TotalMinor - method2TotalMinor
      : method2TotalMinor - method1TotalMinor;

  const evaluation: VietnamTaxEvaluation = {
    status,
    threshold,
    ytdGrossRevenue: input.ytdGrossRevenue,
    ytdDeductibleExpense: input.ytdDeductibleExpense,
    vatRateBps: rates.vatRateBps,
    pitRateBps: rates.pitRateBps,
    method1Vat: Money.vnd(method1VatMinor),
    method1Pit: Money.vnd(method1PitMinor),
    method1Total: Money.vnd(method1TotalMinor),
    method2Vat: Money.vnd(method2VatMinor),
    method2Pit: Money.vnd(method2PitMinor),
    method2Total: Money.vnd(method2TotalMinor),
    recommendedMethod,
    recommendedTotalTax: Money.vnd(recommendedTotalMinor),
    legalTaxSaved: Money.vnd(legalTaxSavedMinor),
    toView(): MerchantTaxView {
      return {
        status,
        thresholdMinor: TAX_EXEMPT_THRESHOLD_VND_MINOR.toString(),
        ytdGrossRevenueMinor: grossMinor.toString(),
        ytdDeductibleExpenseMinor: expenseMinor.toString(),
        vatRateBps: rates.vatRateBps,
        pitRateBps: rates.pitRateBps,
        method1RevenueRatioTaxMinor: method1TotalMinor.toString(),
        method2NetIncomeTaxMinor: method2TotalMinor.toString(),
        recommendedMethod,
        legalTaxSavedMinor: legalTaxSavedMinor.toString()
      };
    }
  };

  return evaluation;
}

export function computeMarginalTaxReserve(input: MarginalTaxReserveInput): Money {
  assertNonNegativeVnd(input.previousYtdGrossRevenue, "previousYtdGrossRevenue");
  assertNonNegativeVnd(input.ytdDeductibleExpense, "ytdDeductibleExpense");
  assertNonNegativeVnd(input.inflowAmount, "inflowAmount");

  if (input.inflowAmount.isZero()) {
    return Money.vnd(0n);
  }

  const rates = SECTOR_TAX_RATES[input.sector];
  const newGross = input.previousYtdGrossRevenue.add(input.inflowAmount);
  const after = evaluateVietnamTax2026({
    sector: input.sector,
    ytdGrossRevenue: newGross,
    ytdDeductibleExpense: input.ytdDeductibleExpense
  });

  if (after.status === "EXEMPT_UNDER_1B") {
    return Money.vnd(0n);
  }

  const sectorCombinedRateBps = BigInt(rates.vatRateBps + rates.pitRateBps);

  if (
    after.status === "APPROACHING_1B" ||
    input.previousYtdGrossRevenue.minorUnits <= TAX_EXEMPT_THRESHOLD_VND_MINOR
  ) {
    if (after.recommendedMethod === "NET_INCOME_DEDUCTION") {
      const prevNet =
        input.previousYtdGrossRevenue.minorUnits > input.ytdDeductibleExpense.minorUnits
          ? input.previousYtdGrossRevenue.minorUnits - input.ytdDeductibleExpense.minorUnits
          : 0n;
      const nextNet =
        newGross.minorUnits > input.ytdDeductibleExpense.minorUnits
          ? newGross.minorUnits - input.ytdDeductibleExpense.minorUnits
          : 0n;
      const marginalVat = (input.inflowAmount.minorUnits * BigInt(rates.vatRateBps)) / BPS_DENOMINATOR;
      const marginalPit = ((nextNet - prevNet) * BigInt(NET_INCOME_PIT_RATE_BPS)) / BPS_DENOMINATOR;
      const reserve = marginalVat + marginalPit;
      return Money.vnd(reserve <= input.inflowAmount.minorUnits ? reserve : input.inflowAmount.minorUnits);
    }

    return Money.vnd((input.inflowAmount.minorUnits * sectorCombinedRateBps) / BPS_DENOMINATOR);
  }

  const before = evaluateVietnamTax2026({
    sector: input.sector,
    ytdGrossRevenue: input.previousYtdGrossRevenue,
    ytdDeductibleExpense: input.ytdDeductibleExpense
  });

  const rawDelta = after.recommendedTotalTax.minorUnits - before.recommendedTotalTax.minorUnits;
  if (rawDelta <= 0n) {
    return Money.vnd(0n);
  }

  return Money.vnd(rawDelta <= input.inflowAmount.minorUnits ? rawDelta : input.inflowAmount.minorUnits);
}
