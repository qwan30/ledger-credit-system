import type {
  BankTxDirection,
  LedgerEntryCategory,
  LoanOfferStatus,
  MerchantProfileView,
  SwipeTriageClassification
} from "@/modules/merchants/merchants.types";

export const MERCHANTS_REPOSITORY = Symbol("MERCHANTS_REPOSITORY");

export interface StoredSwipeItem {
  id: string;
  direction: BankTxDirection;
  amountMinor: bigint;
  counterpartyName: string;
  bankNarrative: string;
  occurredAt: string;
  aiSuggestedCategory: SwipeTriageClassification;
  aiConfidencePercent: number;
  aiReason: string;
}

export interface StoredLedgerEntry {
  id: string;
  direction: BankTxDirection;
  amountMinor: bigint;
  category: LedgerEntryCategory;
  label: string;
  note?: string;
  taxReservedMinor?: bigint;
  occurredAt: string;
}

export interface StoredLoanOffer {
  id: string;
  lenderName: string;
  productName: string;
  maxAmountMinor: bigint;
  annualInterestRatePercent: number;
  tenorMonths: number;
  reviewerNote?: string;
  status: LoanOfferStatus;
}

export interface StoredMerchantState {
  profile: MerchantProfileView;
  ytdGrossRevenueMinor: bigint;
  ytdDeductibleExpenseMinor: bigint;
  verifiedQrInflowMinor: bigint;
  totalBusinessInflowMinor: bigint;
  verifiedQrCount: number;
  triagedBusinessCount: number;
  closedDaysCount: number;
  personalDataHiddenCount: number;
  netPocketMinor: bigint;
  taxReserveMinor: bigint;
  workingCapitalMinor: bigint;
  personalMinor: bigint;
  accruedYieldMinor: bigint;
  passportGeneratedAt: string;
  nextSequence: number;
  swipeQueue: StoredSwipeItem[];
  recentLedger: StoredLedgerEntry[];
  loanOffers: StoredLoanOffer[];
}

export interface MerchantsRepository {
  getState(): StoredMerchantState;
  saveState(state: StoredMerchantState): StoredMerchantState;
  resetState(): StoredMerchantState;
}
