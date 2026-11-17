import { getSharedFallbackMerchantStore } from "@/lib/merchants/fallback-store";
import type { MerchantDemoState } from "@/lib/merchants/types";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function asStr(val: unknown, fallback: string): string {
  if (typeof val === "string" && val.length > 0) {
    return val;
  }
  if (typeof val === "number" || typeof val === "bigint") {
    return String(val);
  }
  return fallback;
}

function asNum(val: unknown, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

export function normalizeDemoState(raw: unknown): MerchantDemoState {
  const seed = getSharedFallbackMerchantStore().getDemoState();
  const root = asRecord(raw);
  const merchantRaw = asRecord(root.merchant ?? root.profile);
  const potsRaw = asRecord(root.pots);
  const taxRaw = asRecord(root.tax ?? root.taxRadar ?? root.taxComparison);
  const passportRaw = asRecord(root.creditPassport ?? root.passport);

  const swipeList = Array.isArray(root.swipeQueue)
    ? root.swipeQueue
    : seed.swipeQueue;
  const ledgerList = Array.isArray(root.recentLedger)
    ? root.recentLedger
    : Array.isArray(root.recentTransactions)
      ? root.recentTransactions
      : [];
  const offerList = Array.isArray(root.loanOffers)
    ? root.loanOffers
    : seed.loanOffers;

  return {
    merchant: {
      id: asStr(merchantRaw.id, seed.merchant.id),
      businessName: asStr(merchantRaw.businessName, seed.merchant.businessName),
      ownerName: asStr(merchantRaw.ownerName, seed.merchant.ownerName),
      taxCode: asStr(merchantRaw.taxCode, seed.merchant.taxCode),
      sector: (merchantRaw.sector as MerchantDemoState["merchant"]["sector"]) ?? seed.merchant.sector,
      linkedBankName: asStr(merchantRaw.linkedBankName, seed.merchant.linkedBankName),
      linkedAccountMasked: asStr(merchantRaw.linkedAccountMasked, seed.merchant.linkedAccountMasked),
      qrCounterCode: asStr(merchantRaw.qrCounterCode, seed.merchant.qrCounterCode),
      overnightYieldBps: asNum(merchantRaw.overnightYieldBps, seed.merchant.overnightYieldBps),
    },
    pots: {
      netPocketMinor: asStr(potsRaw.netPocketMinor, seed.pots.netPocketMinor),
      taxReserveMinor: asStr(potsRaw.taxReserveMinor, seed.pots.taxReserveMinor),
      workingCapitalMinor: asStr(potsRaw.workingCapitalMinor, seed.pots.workingCapitalMinor),
      personalMinor: asStr(potsRaw.personalMinor, seed.pots.personalMinor),
      accruedYieldMinor: asStr(potsRaw.accruedYieldMinor, seed.pots.accruedYieldMinor),
    },
    tax: {
      status: (taxRaw.status as MerchantDemoState["tax"]["status"]) ?? seed.tax.status,
      thresholdMinor: asStr(taxRaw.thresholdMinor, "1000000000"),
      ytdGrossRevenueMinor: asStr(taxRaw.ytdGrossRevenueMinor, seed.tax.ytdGrossRevenueMinor),
      ytdDeductibleExpenseMinor: asStr(taxRaw.ytdDeductibleExpenseMinor, seed.tax.ytdDeductibleExpenseMinor),
      vatRateBps: asNum(taxRaw.vatRateBps, seed.tax.vatRateBps),
      pitRateBps: asNum(taxRaw.pitRateBps, seed.tax.pitRateBps),
      method1RevenueRatioTaxMinor: asStr(taxRaw.method1RevenueRatioTaxMinor, seed.tax.method1RevenueRatioTaxMinor),
      method2NetIncomeTaxMinor: asStr(taxRaw.method2NetIncomeTaxMinor, seed.tax.method2NetIncomeTaxMinor),
      recommendedMethod:
        (taxRaw.recommendedMethod as MerchantDemoState["tax"]["recommendedMethod"]) ??
        seed.tax.recommendedMethod,
      legalTaxSavedMinor: asStr(taxRaw.legalTaxSavedMinor, seed.tax.legalTaxSavedMinor),
    },
    creditPassport: {
      creditScore: asNum(passportRaw.creditScore, seed.creditPassport.creditScore),
      tier: (passportRaw.tier as MerchantDemoState["creditPassport"]["tier"]) ?? seed.creditPassport.tier,
      eligibleUnsecuredLimitMinor: asStr(
        passportRaw.eligibleUnsecuredLimitMinor,
        seed.creditPassport.eligibleUnsecuredLimitMinor,
      ),
      cleanQrRatioPercent: asNum(
        passportRaw.cleanQrRatioPercent,
        seed.creditPassport.cleanQrRatioPercent,
      ),
      taxComplianceScore: asNum(
        passportRaw.taxComplianceScore,
        seed.creditPassport.taxComplianceScore,
      ),
      cashflowConsistencyScore: asNum(
        passportRaw.cashflowConsistencyScore,
        seed.creditPassport.cashflowConsistencyScore,
      ),
      personalDataHiddenCount: asNum(
        passportRaw.personalDataHiddenCount,
        seed.creditPassport.personalDataHiddenCount,
      ),
      sha256ProofHash: asStr(
        passportRaw.sha256ProofHash,
        seed.creditPassport.sha256ProofHash,
      ),
      sandboxBadge: asStr(passportRaw.sandboxBadge, seed.creditPassport.sandboxBadge),
      generatedAt: asStr(passportRaw.generatedAt, seed.creditPassport.generatedAt),
    },
    swipeQueue: swipeList.map((entry, idx) => {
      const item = asRecord(entry);
      return {
        id: asStr(item.id, `swipe-${idx}`),
        direction: item.direction === "INFLOW" ? "INFLOW" : "OUTFLOW",
        amountMinor: asStr(item.amountMinor, "0"),
        counterpartyName: asStr(item.counterpartyName, "Đối tác giao dịch"),
        bankNarrative: asStr(item.bankNarrative, ""),
        occurredAt: asStr(item.occurredAt, new Date().toISOString()),
        aiSuggestedCategory:
          (item.aiSuggestedCategory as MerchantDemoState["swipeQueue"][number]["aiSuggestedCategory"]) ??
          "BUSINESS_EXPENSE",
        aiConfidencePercent: asNum(item.aiConfidencePercent, 92),
        aiReason: asStr(item.aiReason, "Phân loại tự động từ Open Banking AIS"),
      };
    }),
    recentLedger: ledgerList.map((entry, idx) => {
      const item = asRecord(entry);
      return {
        id: asStr(item.id, `ledger-${idx}`),
        direction: item.direction === "OUTFLOW" ? "OUTFLOW" : "INFLOW",
        amountMinor: asStr(item.amountMinor, "0"),
        category:
          (item.category as MerchantDemoState["recentLedger"][number]["category"]) ??
          "BUSINESS_REVENUE",
        label: asStr(item.label ?? item.counterpartyName, "Bút toán sổ cái"),
        note: typeof item.note === "string" ? item.note : undefined,
        taxReservedMinor:
          typeof item.taxReservedMinor === "string"
            ? item.taxReservedMinor
            : undefined,
        occurredAt: asStr(item.occurredAt, new Date().toISOString()),
      };
    }),
    loanOffers: offerList.map((entry, idx) => {
      const item = asRecord(entry);
      return {
        id: asStr(item.id, `offer-${idx}`),
        lenderName: asStr(item.lenderName, "Ngân hàng Đối tác"),
        productName: asStr(item.productName, "Gói Tín Chấp Hộ Kinh Doanh"),
        maxAmountMinor: asStr(item.maxAmountMinor, "100000000"),
        annualInterestRatePercent: asNum(item.annualInterestRatePercent, 9.0),
        tenorMonths: asNum(item.tenorMonths, 12),
        reviewerNote:
          typeof item.reviewerNote === "string" ? item.reviewerNote : undefined,
        status: item.status === "ACCEPTED" ? "ACCEPTED" : "AVAILABLE",
      };
    }),
  };
}
