import { Injectable } from "@nestjs/common";

import type {
  MerchantsRepository,
  StoredLedgerEntry,
  StoredLoanOffer,
  StoredMerchantState,
  StoredSwipeItem
} from "@/modules/merchants/merchants.repository";

function cloneLedgerEntry(entry: StoredLedgerEntry): StoredLedgerEntry {
  return {
    id: entry.id,
    direction: entry.direction,
    amountMinor: entry.amountMinor,
    category: entry.category,
    label: entry.label,
    ...(entry.note !== undefined ? { note: entry.note } : {}),
    ...(entry.taxReservedMinor !== undefined ? { taxReservedMinor: entry.taxReservedMinor } : {}),
    occurredAt: entry.occurredAt
  };
}

function cloneSwipeItem(item: StoredSwipeItem): StoredSwipeItem {
  return { ...item };
}

function cloneLoanOffer(offer: StoredLoanOffer): StoredLoanOffer {
  return {
    id: offer.id,
    lenderName: offer.lenderName,
    productName: offer.productName,
    maxAmountMinor: offer.maxAmountMinor,
    annualInterestRatePercent: offer.annualInterestRatePercent,
    tenorMonths: offer.tenorMonths,
    ...(offer.reviewerNote !== undefined ? { reviewerNote: offer.reviewerNote } : {}),
    status: offer.status
  };
}

function cloneMerchantState(state: StoredMerchantState): StoredMerchantState {
  return {
    profile: { ...state.profile },
    ytdGrossRevenueMinor: state.ytdGrossRevenueMinor,
    ytdDeductibleExpenseMinor: state.ytdDeductibleExpenseMinor,
    verifiedQrInflowMinor: state.verifiedQrInflowMinor,
    totalBusinessInflowMinor: state.totalBusinessInflowMinor,
    verifiedQrCount: state.verifiedQrCount,
    triagedBusinessCount: state.triagedBusinessCount,
    closedDaysCount: state.closedDaysCount,
    personalDataHiddenCount: state.personalDataHiddenCount,
    netPocketMinor: state.netPocketMinor,
    taxReserveMinor: state.taxReserveMinor,
    workingCapitalMinor: state.workingCapitalMinor,
    personalMinor: state.personalMinor,
    accruedYieldMinor: state.accruedYieldMinor,
    passportGeneratedAt: state.passportGeneratedAt,
    nextSequence: state.nextSequence,
    swipeQueue: state.swipeQueue.map(cloneSwipeItem),
    recentLedger: state.recentLedger.map(cloneLedgerEntry),
    loanOffers: state.loanOffers.map(cloneLoanOffer)
  };
}

function createInitialSeedState(): StoredMerchantState {
  return {
    profile: {
      id: "merchant-pho-ba-tu",
      businessName: "Phở Gia Truyền Bà Tư",
      ownerName: "Nguyễn Thị Tư",
      taxCode: "8129405812-001",
      sector: "FNB_MANUFACTURING",
      linkedBankName: "Vietcombank (Open API TT64)",
      linkedAccountMasked: "**** 8868 (Non-Custodial)",
      qrCounterCode: "VIETQR|VCB|PHO-BA-TU|QUAY-01",
      overnightYieldBps: 350
    },
    ytdGrossRevenueMinor: 985_000_000n,
    ytdDeductibleExpenseMinor: 640_000_000n,
    verifiedQrInflowMinor: 896_350_000n,
    totalBusinessInflowMinor: 985_000_000n,
    verifiedQrCount: 4,
    triagedBusinessCount: 3,
    closedDaysCount: 1,
    personalDataHiddenCount: 14,
    netPocketMinor: 84_200_000n,
    taxReserveMinor: 14_800_000n,
    workingCapitalMinor: 45_000_000n,
    personalMinor: 28_500_000n,
    accruedYieldMinor: 412_000n,
    passportGeneratedAt: "2026-11-17T16:59:00.000Z",
    nextSequence: 100,
    swipeQueue: [
      {
        id: "swipe-beef-morning",
        direction: "OUTFLOW",
        amountMinor: 8_500_000n,
        counterpartyName: "Thịt bò & bánh phở mối sáng",
        bankNarrative: "VCB IBFT thanh toan thit bo tuoi",
        occurredAt: "2026-11-17T23:15:00.000Z",
        aiSuggestedCategory: "BUSINESS_EXPENSE",
        aiConfidencePercent: 96,
        aiReason: "NCC nguyên liệu định kỳ mỗi sáng"
      },
      {
        id: "swipe-ila-tuition",
        direction: "OUTFLOW",
        amountMinor: 4_200_000n,
        counterpartyName: "Trung tâm Anh ngữ ILA",
        bankNarrative: "Dong hoc phi tieng Anh cho be",
        occurredAt: "2026-11-18T00:05:00.000Z",
        aiSuggestedCategory: "PERSONAL",
        aiConfidencePercent: 98,
        aiReason: "Chi tiêu gia đình - tự động che khỏi hồ sơ vay"
      },
      {
        id: "swipe-catering-saoviet",
        direction: "INFLOW",
        amountMinor: 22_000_000n,
        counterpartyName: "Công ty TNHH Sự Kiện Sao Việt",
        bankNarrative: "Dat tiec pho hoi thao 250 suat",
        occurredAt: "2026-11-18T00:20:00.000Z",
        aiSuggestedCategory: "BUSINESS_REVENUE",
        aiConfidencePercent: 94,
        aiReason: "Đơn đặt tiệc lớn - chạm ngưỡng 1 tỷ NĐ 141/2026"
      }
    ],
    recentLedger: [
      {
        id: "ledger-seed-qr-01",
        direction: "INFLOW",
        amountMinor: 195_000n,
        category: "BUSINESS_REVENUE",
        label: "Khách quét VietQR bàn 04 (3 tô đặc biệt)",
        taxReservedMinor: 8_775n,
        occurredAt: "2026-11-18T00:12:00.000Z"
      },
      {
        id: "ledger-seed-exp-01",
        direction: "OUTFLOW",
        amountMinor: 1_850_000n,
        category: "BUSINESS_EXPENSE",
        label: "Điện lực EVN Hà Nội - Hóa đơn quầy bếp",
        note: "Khấu trừ chi phí hợp lý NĐ 141/2026",
        occurredAt: "2026-11-17T14:30:00.000Z"
      },
      {
        id: "ledger-seed-yield-01",
        direction: "INFLOW",
        amountMinor: 13_800n,
        category: "OVERNIGHT_YIELD",
        label: "Lãi qua đêm Quỹ Thuế an toàn (3.5%/năm)",
        occurredAt: "2026-11-16T16:59:00.000Z"
      }
    ],
    loanOffers: [
      {
        id: "offer-vpbank-sme",
        lenderName: "VPBank SME",
        productName: "Tín Chấp Hộ Kinh Doanh Sổ Sạch",
        maxAmountMinor: 250_000_000n,
        annualInterestRatePercent: 8.5,
        tenorMonths: 12,
        reviewerNote: "Phê duyệt tự động qua SHA-256 Credit Passport - Giải ngân 5 phút",
        status: "AVAILABLE"
      },
      {
        id: "offer-techcombank-fastcredit",
        lenderName: "Techcombank FastCredit",
        productName: "Thấu Chi Linh Hoạt VietQR Thực Chiến",
        maxAmountMinor: 300_000_000n,
        annualInterestRatePercent: 7.9,
        tenorMonths: 18,
        reviewerNote: "Ưu đãi lãi suất cho hộ F&B tỷ lệ dòng tiền QR sạch > 85%",
        status: "AVAILABLE"
      },
      {
        id: "offer-mb-biz",
        lenderName: "MB Biz",
        productName: "Vốn Xoay Vòng Nguyên Liệu Sáng",
        maxAmountMinor: 180_000_000n,
        annualInterestRatePercent: 7.2,
        tenorMonths: 6,
        reviewerNote: "Không tài sản đảm bảo - Đối soát Open API TT64/2024",
        status: "AVAILABLE"
      }
    ]
  };
}

@Injectable()
export class InMemoryMerchantsRepository implements MerchantsRepository {
  private state: StoredMerchantState = createInitialSeedState();

  getState(): StoredMerchantState {
    return cloneMerchantState(this.state);
  }

  saveState(nextState: StoredMerchantState): StoredMerchantState {
    this.state = cloneMerchantState(nextState);
    return cloneMerchantState(this.state);
  }

  resetState(): StoredMerchantState {
    this.state = createInitialSeedState();
    return cloneMerchantState(this.state);
  }
}
