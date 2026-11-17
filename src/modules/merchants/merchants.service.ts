import { Inject, Injectable } from "@nestjs/common";

import { AppException } from "@/common/errors/app-exception";
import { Money } from "@/common/money/money";
import { computeCreditPassport } from "@/modules/merchants/domain/credit-passport.policy";
import {
  computeMarginalTaxReserve,
  evaluateVietnamTax2026
} from "@/modules/merchants/domain/vietnam-tax-2026.policy";
import {
  MERCHANTS_REPOSITORY,
  type MerchantsRepository,
  type StoredLedgerEntry,
  type StoredMerchantState
} from "@/modules/merchants/merchants.repository";
import type {
  CreateLoanOfferInput,
  SimulateBankTxInput,
  SimulateVietQrInput,
  SwipeTriageInput,
  UpdateMerchantSectorInput
} from "@/modules/merchants/merchants.schemas";
import type {
  BankTxDirection,
  CloseDayResponse,
  DemoState,
  LoanOfferView,
  RecentLedgerItemView,
  SimulateVietQrResponse,
  SwipeQueueItemView,
  SwipeTriageClassification
} from "@/modules/merchants/merchants.types";

const MAX_RECENT_LEDGER_ITEMS = 25;
const PERSONAL_KEYWORDS = [
  "hoc phi",
  "học phí",
  "ila",
  "truong",
  "trường",
  "mam non",
  "mầm non",
  "benh vien",
  "bệnh viện",
  "gia dinh",
  "gia đình",
  "ca nhan",
  "cá nhân",
  "cho be",
  "cho bé"
];

function inferAiTriageSuggestion(
  direction: BankTxDirection,
  counterpartyName: string,
  bankNarrative: string,
  explicitCategory?: SwipeTriageClassification
): {
  aiSuggestedCategory: SwipeTriageClassification;
  aiConfidencePercent: number;
  aiReason: string;
} {
  if (explicitCategory === "BUSINESS_REVENUE") {
    return {
      aiSuggestedCategory: "BUSINESS_REVENUE",
      aiConfidencePercent: 94,
      aiReason: "Nhận diện khoản thu kinh doanh qua Open API TT64"
    };
  }

  if (explicitCategory === "BUSINESS_EXPENSE") {
    return {
      aiSuggestedCategory: "BUSINESS_EXPENSE",
      aiConfidencePercent: 95,
      aiReason: "Nhận diện thanh toán nhà cung cấp nguyên vật liệu hợp lý"
    };
  }

  if (explicitCategory === "PERSONAL") {
    return {
      aiSuggestedCategory: "PERSONAL",
      aiConfidencePercent: 98,
      aiReason: "Chi tiêu gia đình - tự động che khỏi hồ sơ vay"
    };
  }

  const combinedText = `${counterpartyName} ${bankNarrative}`.toLowerCase();
  const isPersonal = PERSONAL_KEYWORDS.some((keyword) => combinedText.includes(keyword));

  if (isPersonal) {
    return {
      aiSuggestedCategory: "PERSONAL",
      aiConfidencePercent: 97,
      aiReason: "Chi tiêu gia đình - tự động che khỏi hồ sơ vay"
    };
  }

  if (direction === "INFLOW") {
    return {
      aiSuggestedCategory: "BUSINESS_REVENUE",
      aiConfidencePercent: 93,
      aiReason: "Khoản thu bán hàng qua tài khoản liên kết Open API"
    };
  }

  return {
    aiSuggestedCategory: "BUSINESS_EXPENSE",
    aiConfidencePercent: 94,
    aiReason: "Chi phí nguyên vật liệu / vận hành được khấu trừ NĐ 141/2026"
  };
}

function mapRecentLedgerView(entry: StoredLedgerEntry): RecentLedgerItemView {
  return {
    id: entry.id,
    direction: entry.direction,
    amountMinor: entry.amountMinor.toString(),
    category: entry.category,
    label: entry.label,
    ...(entry.note !== undefined ? { note: entry.note } : {}),
    ...(entry.taxReservedMinor !== undefined
      ? { taxReservedMinor: entry.taxReservedMinor.toString() }
      : {}),
    occurredAt: entry.occurredAt
  };
}

@Injectable()
export class MerchantsService {
  constructor(
    @Inject(MERCHANTS_REPOSITORY) private readonly repository: MerchantsRepository
  ) {}

  getDemoState(): DemoState {
    return this.buildDemoState(this.repository.getState());
  }

  simulateVietQr(input: SimulateVietQrInput): SimulateVietQrResponse {
    const current = this.repository.getState();
    const beforeState = this.buildDemoState(current);
    const amount = Money.vnd(input.amountMinor);
    const previousGross = Money.vnd(current.ytdGrossRevenueMinor);
    const deductibleExpense = Money.vnd(current.ytdDeductibleExpenseMinor);

    const taxReserved = computeMarginalTaxReserve({
      sector: current.profile.sector,
      previousYtdGrossRevenue: previousGross,
      ytdDeductibleExpense: deductibleExpense,
      inflowAmount: amount
    });
    const netPocketDelta = amount.subtract(taxReserved);
    const nextSeq = current.nextSequence + 1;
    const nowIso = new Date().toISOString();
    const label = input.itemLabel ?? "Khách quét VietQR tại quầy";

    const newLedgerEntry: StoredLedgerEntry = {
      id: `ledger-qr-${nextSeq}`,
      direction: "INFLOW",
      amountMinor: amount.minorUnits,
      category: "BUSINESS_REVENUE",
      label,
      ...(input.note !== undefined ? { note: input.note } : {}),
      taxReservedMinor: taxReserved.minorUnits,
      occurredAt: nowIso
    };

    const updated = this.repository.saveState({
      ...current,
      ytdGrossRevenueMinor: previousGross.add(amount).minorUnits,
      verifiedQrInflowMinor: Money.vnd(current.verifiedQrInflowMinor).add(amount).minorUnits,
      totalBusinessInflowMinor: Money.vnd(current.totalBusinessInflowMinor).add(amount).minorUnits,
      verifiedQrCount: current.verifiedQrCount + 1,
      netPocketMinor: Money.vnd(current.netPocketMinor).add(netPocketDelta).minorUnits,
      taxReserveMinor: Money.vnd(current.taxReserveMinor).add(taxReserved).minorUnits,
      passportGeneratedAt: nowIso,
      nextSequence: nextSeq,
      recentLedger: [newLedgerEntry, ...current.recentLedger].slice(0, MAX_RECENT_LEDGER_ITEMS)
    });

    const afterState = this.buildDemoState(updated);
    const scoreDelta =
      afterState.creditPassport.creditScore - beforeState.creditPassport.creditScore;

    return {
      data: afterState,
      notification: {
        headline: `Ting-ting! +${amount.minorUnits.toString()} ₫ (${label})`,
        netPocketMinor: netPocketDelta.minorUnits.toString(),
        taxReservedMinor: taxReserved.minorUnits.toString(),
        scoreDelta
      }
    };
  }

  simulateBankTx(input: SimulateBankTxInput): { data: DemoState } {
    const current = this.repository.getState();
    const amount = Money.vnd(input.amountMinor);
    const nextSeq = current.nextSequence + 1;
    const nowIso = new Date().toISOString();
    const suggestion = inferAiTriageSuggestion(
      input.direction,
      input.counterpartyName,
      input.bankNarrative,
      input.aiSuggestedCategory
    );

    const updated = this.repository.saveState({
      ...current,
      nextSequence: nextSeq,
      swipeQueue: [
        {
          id: `swipe-${nextSeq}`,
          direction: input.direction,
          amountMinor: amount.minorUnits,
          counterpartyName: input.counterpartyName,
          bankNarrative: input.bankNarrative,
          occurredAt: nowIso,
          aiSuggestedCategory: suggestion.aiSuggestedCategory,
          aiConfidencePercent: suggestion.aiConfidencePercent,
          aiReason: suggestion.aiReason
        },
        ...current.swipeQueue
      ]
    });

    return { data: this.buildDemoState(updated) };
  }

  swipeTriage(itemId: string, input: SwipeTriageInput): { data: DemoState } {
    const current = this.repository.getState();
    const item = current.swipeQueue.find((candidate) => candidate.id === itemId);

    if (!item) {
      throw new AppException(
        404,
        "swipe_item_not_found",
        "Swipe queue item was not found or has already been triaged."
      );
    }

    const remainingQueue = current.swipeQueue.filter((candidate) => candidate.id !== itemId);
    const amount = Money.vnd(item.amountMinor);
    const nextSeq = current.nextSequence + 1;
    const nowIso = new Date().toISOString();

    if (input.classification === "PERSONAL") {
      const currentPersonal = Money.vnd(current.personalMinor);
      const updatedPersonalMinor =
        item.direction === "INFLOW"
          ? currentPersonal.add(amount).minorUnits
          : currentPersonal.minorUnits >= amount.minorUnits
            ? currentPersonal.subtract(amount).minorUnits
            : 0n;

      const personalEntry: StoredLedgerEntry = {
        id: `ledger-personal-${nextSeq}`,
        direction: item.direction,
        amountMinor: amount.minorUnits,
        category: "PERSONAL",
        label: item.counterpartyName,
        note: item.bankNarrative,
        occurredAt: nowIso
      };

      const updated = this.repository.saveState({
        ...current,
        personalDataHiddenCount: current.personalDataHiddenCount + 1,
        personalMinor: updatedPersonalMinor,
        nextSequence: nextSeq,
        swipeQueue: remainingQueue,
        recentLedger: [personalEntry, ...current.recentLedger].slice(0, MAX_RECENT_LEDGER_ITEMS)
      });

      return { data: this.buildDemoState(updated) };
    }

    if (input.classification === "BUSINESS_EXPENSE") {
      const workingCapital = Money.vnd(current.workingCapitalMinor);
      let nextWorkingCapitalMinor = workingCapital.minorUnits;
      let nextNetPocketMinor = current.netPocketMinor;

      if (workingCapital.minorUnits >= amount.minorUnits) {
        nextWorkingCapitalMinor = workingCapital.subtract(amount).minorUnits;
      } else {
        const shortfallMinor = amount.minorUnits - workingCapital.minorUnits;
        nextWorkingCapitalMinor = 0n;
        nextNetPocketMinor =
          current.netPocketMinor >= shortfallMinor ? current.netPocketMinor - shortfallMinor : 0n;
      }

      const expenseEntry: StoredLedgerEntry = {
        id: `ledger-exp-${nextSeq}`,
        direction: item.direction,
        amountMinor: amount.minorUnits,
        category: "BUSINESS_EXPENSE",
        label: item.counterpartyName,
        note: item.bankNarrative,
        occurredAt: nowIso
      };

      const updated = this.repository.saveState({
        ...current,
        ytdDeductibleExpenseMinor: Money.vnd(current.ytdDeductibleExpenseMinor).add(amount)
          .minorUnits,
        triagedBusinessCount: current.triagedBusinessCount + 1,
        workingCapitalMinor: nextWorkingCapitalMinor,
        netPocketMinor: nextNetPocketMinor,
        passportGeneratedAt: nowIso,
        nextSequence: nextSeq,
        swipeQueue: remainingQueue,
        recentLedger: [expenseEntry, ...current.recentLedger].slice(0, MAX_RECENT_LEDGER_ITEMS)
      });

      return { data: this.buildDemoState(updated) };
    }

    const previousGross = Money.vnd(current.ytdGrossRevenueMinor);
    const taxReserved = computeMarginalTaxReserve({
      sector: current.profile.sector,
      previousYtdGrossRevenue: previousGross,
      ytdDeductibleExpense: Money.vnd(current.ytdDeductibleExpenseMinor),
      inflowAmount: amount
    });
    const netPocketDelta = amount.subtract(taxReserved);

    const revenueEntry: StoredLedgerEntry = {
      id: `ledger-rev-${nextSeq}`,
      direction: item.direction,
      amountMinor: amount.minorUnits,
      category: "BUSINESS_REVENUE",
      label: item.counterpartyName,
      note: item.bankNarrative,
      taxReservedMinor: taxReserved.minorUnits,
      occurredAt: nowIso
    };

    const updated = this.repository.saveState({
      ...current,
      ytdGrossRevenueMinor: previousGross.add(amount).minorUnits,
      totalBusinessInflowMinor: Money.vnd(current.totalBusinessInflowMinor).add(amount).minorUnits,
      triagedBusinessCount: current.triagedBusinessCount + 1,
      netPocketMinor: Money.vnd(current.netPocketMinor).add(netPocketDelta).minorUnits,
      taxReserveMinor: Money.vnd(current.taxReserveMinor).add(taxReserved).minorUnits,
      passportGeneratedAt: nowIso,
      nextSequence: nextSeq,
      swipeQueue: remainingQueue,
      recentLedger: [revenueEntry, ...current.recentLedger].slice(0, MAX_RECENT_LEDGER_ITEMS)
    });

    return { data: this.buildDemoState(updated) };
  }

  closeDay(): CloseDayResponse {
    const current = this.repository.getState();
    const earningBaseMinor =
      current.netPocketMinor + current.taxReserveMinor + current.workingCapitalMinor;
    const rawDailyYieldMinor =
      (earningBaseMinor * BigInt(current.profile.overnightYieldBps)) / (10_000n * 365n);
    const yieldEarned = Money.vnd(
      earningBaseMinor > 0n && rawDailyYieldMinor < 1_000n ? 1_000n : rawDailyYieldMinor
    );

    const nextSeq = current.nextSequence + 1;
    const nowIso = new Date().toISOString();
    const yieldEntry: StoredLedgerEntry = {
      id: `ledger-yield-${nextSeq}`,
      direction: "INFLOW",
      amountMinor: yieldEarned.minorUnits,
      category: "OVERNIGHT_YIELD",
      label: "Khóa sổ 23:59 - Cộng lãi qua đêm Quỹ Thuế & Vốn nhàn rỗi",
      occurredAt: nowIso
    };

    const updated = this.repository.saveState({
      ...current,
      closedDaysCount: current.closedDaysCount + 1,
      taxReserveMinor: Money.vnd(current.taxReserveMinor).add(yieldEarned).minorUnits,
      accruedYieldMinor: Money.vnd(current.accruedYieldMinor).add(yieldEarned).minorUnits,
      passportGeneratedAt: nowIso,
      nextSequence: nextSeq,
      recentLedger: [yieldEntry, ...current.recentLedger].slice(0, MAX_RECENT_LEDGER_ITEMS)
    });

    const data = this.buildDemoState(updated);
    return {
      data,
      closeSummary: {
        yieldEarnedMinor: yieldEarned.minorUnits.toString(),
        newCreditScore: data.creditPassport.creditScore,
        newPassportHash: data.creditPassport.sha256ProofHash
      }
    };
  }

  updateSector(input: UpdateMerchantSectorInput): { data: DemoState } {
    const current = this.repository.getState();
    const updated = this.repository.saveState({
      ...current,
      profile: {
        ...current.profile,
        sector: input.sector
      },
      passportGeneratedAt: new Date().toISOString()
    });

    return { data: this.buildDemoState(updated) };
  }

  createLoanOffer(input: CreateLoanOfferInput): { data: DemoState } {
    const current = this.repository.getState();
    const maxAmount = Money.vnd(input.maxAmountMinor);
    const nextSeq = current.nextSequence + 1;

    const updated = this.repository.saveState({
      ...current,
      nextSequence: nextSeq,
      loanOffers: [
        {
          id: `offer-custom-${nextSeq}`,
          lenderName: input.lenderName,
          productName: input.productName,
          maxAmountMinor: maxAmount.minorUnits,
          annualInterestRatePercent: input.annualInterestRatePercent,
          tenorMonths: input.tenorMonths,
          ...(input.reviewerNote !== undefined ? { reviewerNote: input.reviewerNote } : {}),
          status: "AVAILABLE"
        },
        ...current.loanOffers
      ]
    });

    return { data: this.buildDemoState(updated) };
  }

  acceptLoanOffer(offerId: string): { data: DemoState } {
    const current = this.repository.getState();
    const target = current.loanOffers.find((offer) => offer.id === offerId);

    if (!target) {
      throw new AppException(404, "loan_offer_not_found", "Loan offer was not found.");
    }

    if (target.status === "ACCEPTED") {
      return { data: this.buildDemoState(current) };
    }

    const disbursement = Money.vnd(target.maxAmountMinor);
    const nextSeq = current.nextSequence + 1;
    const nowIso = new Date().toISOString();

    const loanLedgerEntry: StoredLedgerEntry = {
      id: `ledger-loan-${nextSeq}`,
      direction: "INFLOW",
      amountMinor: disbursement.minorUnits,
      category: "LOAN_DISBURSEMENT",
      label: `Giải ngân tín chấp ${target.lenderName} (${target.productName})`,
      occurredAt: nowIso
    };

    const updated = this.repository.saveState({
      ...current,
      workingCapitalMinor: Money.vnd(current.workingCapitalMinor).add(disbursement).minorUnits,
      passportGeneratedAt: nowIso,
      nextSequence: nextSeq,
      loanOffers: current.loanOffers.map((offer) =>
        offer.id === offerId ? { ...offer, status: "ACCEPTED" as const } : offer
      ),
      recentLedger: [loanLedgerEntry, ...current.recentLedger].slice(0, MAX_RECENT_LEDGER_ITEMS)
    });

    return { data: this.buildDemoState(updated) };
  }

  resetDemo(): { data: DemoState } {
    return { data: this.buildDemoState(this.repository.resetState()) };
  }

  private buildDemoState(state: StoredMerchantState): DemoState {
    const ytdGross = Money.vnd(state.ytdGrossRevenueMinor);
    const ytdExpense = Money.vnd(state.ytdDeductibleExpenseMinor);
    const taxEvaluation = evaluateVietnamTax2026({
      sector: state.profile.sector,
      ytdGrossRevenue: ytdGross,
      ytdDeductibleExpense: ytdExpense
    });

    const creditPassport = computeCreditPassport({
      merchantId: state.profile.id,
      taxCode: state.profile.taxCode,
      sector: state.profile.sector,
      ytdGrossRevenue: ytdGross,
      ytdDeductibleExpense: ytdExpense,
      taxReserve: Money.vnd(state.taxReserveMinor),
      recommendedTaxLiability: taxEvaluation.recommendedTotalTax,
      taxStatus: taxEvaluation.status,
      verifiedQrInflow: Money.vnd(state.verifiedQrInflowMinor),
      totalBusinessInflow: Money.vnd(state.totalBusinessInflowMinor),
      verifiedQrCount: state.verifiedQrCount,
      triagedBusinessCount: state.triagedBusinessCount,
      closedDaysCount: state.closedDaysCount,
      personalDataHiddenCount: state.personalDataHiddenCount,
      transactions: state.recentLedger.map((entry) => ({
        id: entry.id,
        direction: entry.direction,
        amountMinor: entry.amountMinor,
        category: entry.category,
        label: entry.label,
        ...(entry.note !== undefined ? { note: entry.note } : {})
      })),
      generatedAt: state.passportGeneratedAt
    });

    const swipeQueue: SwipeQueueItemView[] = state.swipeQueue.map((item) => ({
      id: item.id,
      direction: item.direction,
      amountMinor: item.amountMinor.toString(),
      counterpartyName: item.counterpartyName,
      bankNarrative: item.bankNarrative,
      occurredAt: item.occurredAt,
      aiSuggestedCategory: item.aiSuggestedCategory,
      aiConfidencePercent: item.aiConfidencePercent,
      aiReason: item.aiReason
    }));

    const loanOffers: LoanOfferView[] = state.loanOffers.map((offer) => ({
      id: offer.id,
      lenderName: offer.lenderName,
      productName: offer.productName,
      maxAmountMinor: offer.maxAmountMinor.toString(),
      annualInterestRatePercent: offer.annualInterestRatePercent,
      tenorMonths: offer.tenorMonths,
      ...(offer.reviewerNote !== undefined ? { reviewerNote: offer.reviewerNote } : {}),
      status: offer.status
    }));

    return {
      merchant: { ...state.profile },
      pots: {
        netPocketMinor: state.netPocketMinor.toString(),
        taxReserveMinor: state.taxReserveMinor.toString(),
        workingCapitalMinor: state.workingCapitalMinor.toString(),
        personalMinor: state.personalMinor.toString(),
        accruedYieldMinor: state.accruedYieldMinor.toString()
      },
      tax: taxEvaluation.toView(),
      creditPassport,
      swipeQueue,
      recentLedger: state.recentLedger.map(mapRecentLedgerView),
      loanOffers
    };
  }
}
