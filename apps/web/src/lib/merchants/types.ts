import { z } from "zod";

export const MERCHANT_SECTORS = [
  "FNB_MANUFACTURING",
  "RETAIL_GOODS",
  "SERVICES",
  "PROPERTY_LEASING",
] as const;

export type MerchantSector = (typeof MERCHANT_SECTORS)[number];

export type TaxStatus = "EXEMPT_UNDER_1B" | "APPROACHING_1B" | "TAXABLE_OVER_1B";

export type TaxMethod = "EXEMPT" | "REVENUE_RATIO" | "NET_INCOME_DEDUCTION";

export type CreditTier = "A_PRIME" | "B_GROWTH" | "C_BUILDING";

export const SWIPE_CLASSIFICATIONS = [
  "BUSINESS_REVENUE",
  "BUSINESS_EXPENSE",
  "PERSONAL",
] as const;

export type SwipeClassification = (typeof SWIPE_CLASSIFICATIONS)[number];

export type LedgerCategory =
  | "BUSINESS_REVENUE"
  | "BUSINESS_EXPENSE"
  | "PERSONAL"
  | "LOAN_DISBURSEMENT"
  | "OVERNIGHT_YIELD";

export type EngineSource = "live-api" | "fallback";

export interface MerchantProfile {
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

export interface MerchantPots {
  netPocketMinor: string;
  taxReserveMinor: string;
  workingCapitalMinor: string;
  personalMinor: string;
  accruedYieldMinor: string;
}

export interface MerchantTaxState {
  status: TaxStatus;
  thresholdMinor: string;
  ytdGrossRevenueMinor: string;
  ytdDeductibleExpenseMinor: string;
  vatRateBps: number;
  pitRateBps: number;
  method1RevenueRatioTaxMinor: string;
  method2NetIncomeTaxMinor: string;
  recommendedMethod: TaxMethod;
  legalTaxSavedMinor: string;
}

export interface CreditPassportState {
  creditScore: number;
  tier: CreditTier;
  eligibleUnsecuredLimitMinor: string;
  cleanQrRatioPercent: number;
  taxComplianceScore: number;
  cashflowConsistencyScore: number;
  personalDataHiddenCount: number;
  sha256ProofHash: string;
  sandboxBadge: string;
  generatedAt: string;
}

export interface SwipeQueueItem {
  id: string;
  direction: "INFLOW" | "OUTFLOW";
  amountMinor: string;
  counterpartyName: string;
  bankNarrative: string;
  occurredAt: string;
  aiSuggestedCategory: SwipeClassification;
  aiConfidencePercent: number;
  aiReason: string;
}

export interface RecentLedgerItem {
  id: string;
  direction: "INFLOW" | "OUTFLOW";
  amountMinor: string;
  category: LedgerCategory;
  label: string;
  note?: string;
  taxReservedMinor?: string;
  occurredAt: string;
}

export interface LoanOfferItem {
  id: string;
  lenderName: string;
  productName: string;
  maxAmountMinor: string;
  annualInterestRatePercent: number;
  tenorMonths: number;
  reviewerNote?: string;
  status: "AVAILABLE" | "ACCEPTED";
}

export interface MerchantDemoState {
  merchant: MerchantProfile;
  pots: MerchantPots;
  tax: MerchantTaxState;
  creditPassport: CreditPassportState;
  swipeQueue: SwipeQueueItem[];
  recentLedger: RecentLedgerItem[];
  loanOffers: LoanOfferItem[];
}

export interface VietQrNotification {
  headline: string;
  amountMinor?: string;
  netPocketMinor: string;
  taxReservedMinor: string;
  scoreDelta: number;
}

export interface CloseDaySummary {
  yieldEarnedMinor: string;
  newCreditScore: number;
  newPassportHash: string;
}

export interface MerchantMutationEnvelope {
  data: MerchantDemoState;
  notification?: VietQrNotification;
  closeSummary?: CloseDaySummary;
  source?: EngineSource;
}

export const positiveVndStringSchema = z
  .string()
  .regex(/^[1-9]\d*$/, "Số tiền VND phải là chuỗi số nguyên dương");

export const simulateVietQrSchema = z.object({
  amountMinor: positiveVndStringSchema,
  itemLabel: z.string().trim().min(1).max(160).optional(),
  note: z.string().trim().max(240).optional(),
});

export const simulateBankTxSchema = z.object({
  direction: z.enum(["INFLOW", "OUTFLOW"]),
  amountMinor: positiveVndStringSchema,
  counterpartyName: z.string().trim().min(1).max(160),
  bankNarrative: z.string().trim().min(1).max(240),
  aiSuggestedCategory: z.enum(SWIPE_CLASSIFICATIONS).optional(),
});

export const swipeTriageSchema = z.object({
  classification: z.enum(SWIPE_CLASSIFICATIONS),
});

export const updateSectorSchema = z.object({
  sector: z.enum(MERCHANT_SECTORS),
});

export const createLoanOfferSchema = z.object({
  lenderName: z.string().trim().min(2).max(100),
  productName: z.string().trim().min(2).max(140),
  maxAmountMinor: positiveVndStringSchema,
  annualInterestRatePercent: z.number().positive().max(40),
  tenorMonths: z.number().int().min(1).max(60),
  reviewerNote: z.string().trim().max(240).optional(),
});
