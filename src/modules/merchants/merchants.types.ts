export const MERCHANT_SECTORS = [
  "RETAIL_GOODS",
  "FNB_MANUFACTURING",
  "SERVICES",
  "PROPERTY_LEASING"
] as const;

export type MerchantSector = (typeof MERCHANT_SECTORS)[number];

export type TaxThresholdStatus = "EXEMPT_UNDER_1B" | "APPROACHING_1B" | "TAXABLE_OVER_1B";

export type TaxRecommendedMethod = "EXEMPT" | "REVENUE_RATIO" | "NET_INCOME_DEDUCTION";

export type CreditPassportTier = "A_PRIME" | "B_GROWTH" | "C_BUILDING";

export const BANK_TX_DIRECTIONS = ["INFLOW", "OUTFLOW"] as const;

export type BankTxDirection = (typeof BANK_TX_DIRECTIONS)[number];

export const SWIPE_TRIAGE_CLASSIFICATIONS = [
  "BUSINESS_REVENUE",
  "BUSINESS_EXPENSE",
  "PERSONAL"
] as const;

export type SwipeTriageClassification = (typeof SWIPE_TRIAGE_CLASSIFICATIONS)[number];

export type LedgerEntryCategory =
  | "BUSINESS_REVENUE"
  | "BUSINESS_EXPENSE"
  | "PERSONAL"
  | "LOAN_DISBURSEMENT"
  | "OVERNIGHT_YIELD";

export type LoanOfferStatus = "AVAILABLE" | "ACCEPTED";

export interface MerchantProfileView {
  id: string;
  businessName: string;
  ownerName: string;
  taxCode: string;
  sector: MerchantSector;
  linkedBankName: string;
  linkedAccountMasked: string;
  qrCounterCode: string;
  overnightYieldBps: number;
}

export interface MerchantPotsView {
  netPocketMinor: string;
  taxReserveMinor: string;
  workingCapitalMinor: string;
  personalMinor: string;
  accruedYieldMinor: string;
}

export interface MerchantTaxView {
  status: TaxThresholdStatus;
  thresholdMinor: string;
  ytdGrossRevenueMinor: string;
  ytdDeductibleExpenseMinor: string;
  vatRateBps: number;
  pitRateBps: number;
  method1RevenueRatioTaxMinor: string;
  method2NetIncomeTaxMinor: string;
  recommendedMethod: TaxRecommendedMethod;
  legalTaxSavedMinor: string;
}

export interface CreditPassportView {
  creditScore: number;
  tier: CreditPassportTier;
  eligibleUnsecuredLimitMinor: string;
  cleanQrRatioPercent: number;
  taxComplianceScore: number;
  cashflowConsistencyScore: number;
  personalDataHiddenCount: number;
  sha256ProofHash: string;
  sandboxBadge: string;
  generatedAt: string;
}

export interface SwipeQueueItemView {
  id: string;
  direction: BankTxDirection;
  amountMinor: string;
  counterpartyName: string;
  bankNarrative: string;
  occurredAt: string;
  aiSuggestedCategory: SwipeTriageClassification;
  aiConfidencePercent: number;
  aiReason: string;
}

export interface RecentLedgerItemView {
  id: string;
  direction: BankTxDirection;
  amountMinor: string;
  category: LedgerEntryCategory;
  label: string;
  note?: string;
  taxReservedMinor?: string;
  occurredAt: string;
}

export interface LoanOfferView {
  id: string;
  lenderName: string;
  productName: string;
  maxAmountMinor: string;
  annualInterestRatePercent: number;
  tenorMonths: number;
  reviewerNote?: string;
  status: LoanOfferStatus;
}

export interface DemoState {
  merchant: MerchantProfileView;
  pots: MerchantPotsView;
  tax: MerchantTaxView;
  creditPassport: CreditPassportView;
  swipeQueue: SwipeQueueItemView[];
  recentLedger: RecentLedgerItemView[];
  loanOffers: LoanOfferView[];
}

export interface VietQrNotificationView {
  headline: string;
  netPocketMinor: string;
  taxReservedMinor: string;
  scoreDelta: number;
}

export interface SimulateVietQrResponse {
  data: DemoState;
  notification: VietQrNotificationView;
}

export interface CloseDaySummaryView {
  yieldEarnedMinor: string;
  newCreditScore: number;
  newPassportHash: string;
}

export interface CloseDayResponse {
  data: DemoState;
  closeSummary: CloseDaySummaryView;
}
