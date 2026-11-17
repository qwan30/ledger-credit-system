import { createHash } from "node:crypto";
import { z } from "zod";

import { formatVnd, parseMinorBigInt } from "@/lib/merchants/format";
import {
  createLoanOfferSchema,
  simulateBankTxSchema,
  simulateVietQrSchema,
  swipeTriageSchema,
  updateSectorSchema,
  type CloseDaySummary,
  type CreditPassportState,
  type CreditTier,
  type LoanOfferItem,
  type MerchantDemoState,
  type MerchantProfile,
  type MerchantSector,
  type MerchantTaxState,
  type RecentLedgerItem,
  type SwipeClassification,
  type SwipeQueueItem,
  type VietQrNotification,
} from "@/lib/merchants/types";

const ZERO = BigInt(0);
const BPS_DENOMINATOR = BigInt(10000);
const TAX_EXEMPT_THRESHOLD = BigInt("1000000000");
const TAX_APPROACHING_THRESHOLD = BigInt("900000000");
const NET_INCOME_PIT_BPS = BigInt(1500);
const SANDBOX_BADGE =
  "NHNN Sandbox Decree 94/2025 & 382/2026 - Open API + Credit Scoring";

const SECTOR_RATES: Record<
  MerchantSector,
  { vatRateBps: bigint; pitRateBps: bigint }
> = {
  RETAIL_GOODS: { vatRateBps: BigInt(100), pitRateBps: BigInt(50) },
  FNB_MANUFACTURING: { vatRateBps: BigInt(300), pitRateBps: BigInt(150) },
  SERVICES: { vatRateBps: BigInt(500), pitRateBps: BigInt(200) },
  PROPERTY_LEASING: { vatRateBps: BigInt(500), pitRateBps: BigInt(500) },
};

interface InternalStoreState {
  merchant: MerchantProfile;
  ytdGrossRevenue: bigint;
  ytdDeductibleExpense: bigint;
  netPocket: bigint;
  taxReserve: bigint;
  workingCapital: bigint;
  personal: bigint;
  accruedYield: bigint;
  personalDataHiddenCount: number;
  closedDaysCount: number;
  businessQrCount: number;
  totalBusinessInflowCount: number;
  sequenceCounter: number;
  swipeQueue: SwipeQueueItem[];
  recentLedger: RecentLedgerItem[];
  loanOffers: LoanOfferItem[];
}

function computeDecree141Tax(
  sector: MerchantSector,
  ytdGrossRevenue: bigint,
  ytdDeductibleExpense: bigint,
): MerchantTaxState {
  const { vatRateBps, pitRateBps } = SECTOR_RATES[sector];

  const status =
    ytdGrossRevenue > TAX_EXEMPT_THRESHOLD
      ? "TAXABLE_OVER_1B"
      : ytdGrossRevenue >= TAX_APPROACHING_THRESHOLD
        ? "APPROACHING_1B"
        : "EXEMPT_UNDER_1B";

  if (ytdGrossRevenue <= TAX_EXEMPT_THRESHOLD) {
    return {
      status,
      thresholdMinor: TAX_EXEMPT_THRESHOLD.toString(),
      ytdGrossRevenueMinor: ytdGrossRevenue.toString(),
      ytdDeductibleExpenseMinor: ytdDeductibleExpense.toString(),
      vatRateBps: Number(vatRateBps),
      pitRateBps: Number(pitRateBps),
      method1RevenueRatioTaxMinor: "0",
      method2NetIncomeTaxMinor: "0",
      recommendedMethod: "EXEMPT",
      legalTaxSavedMinor: "0",
    };
  }

  const vat = (ytdGrossRevenue * vatRateBps) / BPS_DENOMINATOR;
  const excessOver1B = ytdGrossRevenue - TAX_EXEMPT_THRESHOLD;
  const method1Pit = (excessOver1B * pitRateBps) / BPS_DENOMINATOR;
  const method1Total = vat + method1Pit;

  const netIncome =
    ytdGrossRevenue > ytdDeductibleExpense
      ? ytdGrossRevenue - ytdDeductibleExpense
      : ZERO;
  const method2Pit = (netIncome * NET_INCOME_PIT_BPS) / BPS_DENOMINATOR;
  const method2Total = vat + method2Pit;

  const recommendedMethod =
    method2Total <= method1Total ? "NET_INCOME_DEDUCTION" : "REVENUE_RATIO";
  const saved =
    method1Total > method2Total
      ? method1Total - method2Total
      : method2Total - method1Total;

  return {
    status,
    thresholdMinor: TAX_EXEMPT_THRESHOLD.toString(),
    ytdGrossRevenueMinor: ytdGrossRevenue.toString(),
    ytdDeductibleExpenseMinor: ytdDeductibleExpense.toString(),
    vatRateBps: Number(vatRateBps),
    pitRateBps: Number(pitRateBps),
    method1RevenueRatioTaxMinor: method1Total.toString(),
    method2NetIncomeTaxMinor: method2Total.toString(),
    recommendedMethod,
    legalTaxSavedMinor: saved.toString(),
  };
}

function computeCreditPassport(state: InternalStoreState): CreditPassportState {
  const cleanQrRatioPercent = Math.min(
    99,
    Math.max(
      70,
      Math.round(
        (state.businessQrCount / Math.max(1, state.totalBusinessInflowCount)) *
          100,
      ),
    ),
  );

  const expenseCoverageRatio =
    state.ytdGrossRevenue > ZERO
      ? Number((state.ytdDeductibleExpense * BigInt(100)) / state.ytdGrossRevenue)
      : 0;
  const taxComplianceScore = Math.min(
    99,
    Math.max(72, 82 + Math.min(12, Math.floor(expenseCoverageRatio / 6)) + state.closedDaysCount),
  );
  const cashflowConsistencyScore = Math.min(
    98,
    86 + Math.min(10, state.closedDaysCount * 2 + Math.floor(state.businessQrCount / 3)),
  );

  const rawScore =
    520 +
    Math.round(cleanQrRatioPercent * 0.95) +
    Math.round(taxComplianceScore * 0.85) +
    Math.round(cashflowConsistencyScore * 0.65) +
    state.closedDaysCount * 3;
  const creditScore = Math.min(850, Math.max(300, rawScore));

  const tier: CreditTier =
    creditScore >= 740
      ? "A_PRIME"
      : creditScore >= 640
        ? "B_GROWTH"
        : "C_BUILDING";

  const netAnnualMargin =
    state.ytdGrossRevenue > state.ytdDeductibleExpense
      ? state.ytdGrossRevenue - state.ytdDeductibleExpense
      : BigInt("120000000");
  const monthlyVerifiedNet = netAnnualMargin / BigInt(12);
  const multiplier =
    tier === "A_PRIME" ? BigInt(8) : tier === "B_GROWTH" ? BigInt(6) : BigInt(3);
  const rawLimit = monthlyVerifiedNet * multiplier;
  const oneMillion = BigInt("1000000");
  const roundedLimit = (rawLimit / oneMillion) * oneMillion;

  const businessCanonicalPayload = JSON.stringify({
    merchantId: state.merchant.id,
    taxCode: state.merchant.taxCode,
    sector: state.merchant.sector,
    ytdGrossRevenueMinor: state.ytdGrossRevenue.toString(),
    ytdDeductibleExpenseMinor: state.ytdDeductibleExpense.toString(),
    netPocketMinor: state.netPocket.toString(),
    taxReserveMinor: state.taxReserve.toString(),
    workingCapitalMinor: state.workingCapital.toString(),
    accruedYieldMinor: state.accruedYield.toString(),
    cleanQrRatioPercent,
    taxComplianceScore,
    cashflowConsistencyScore,
    closedDaysCount: state.closedDaysCount,
  });

  const sha256ProofHash = createHash("sha256")
    .update(businessCanonicalPayload)
    .digest("hex");

  return {
    creditScore,
    tier,
    eligibleUnsecuredLimitMinor: roundedLimit.toString(),
    cleanQrRatioPercent,
    taxComplianceScore,
    cashflowConsistencyScore,
    personalDataHiddenCount: state.personalDataHiddenCount,
    sha256ProofHash,
    sandboxBadge: SANDBOX_BADGE,
    generatedAt: "2026-11-18T00:00:00.000Z",
  };
}

function buildSeedState(): InternalStoreState {
  return {
    merchant: {
      id: "merchant-pho-ba-tu",
      businessName: "Phở Gia Truyền Bà Tư",
      ownerName: "Nguyễn Thị Tư",
      taxCode: "8129405812-001",
      sector: "FNB_MANUFACTURING",
      linkedBankName: "Vietcombank (Open API TT64)",
      linkedAccountMasked: "**** 8868 (Non-Custodial)",
      qrCounterCode: "VIETQR|VCB|PHO-BA-TU|QUAY-01",
      overnightYieldBps: 350,
    },
    ytdGrossRevenue: BigInt("985000000"),
    ytdDeductibleExpense: BigInt("640000000"),
    netPocket: BigInt("84200000"),
    taxReserve: BigInt("14800000"),
    workingCapital: BigInt("45000000"),
    personal: BigInt("28500000"),
    accruedYield: BigInt("412000"),
    personalDataHiddenCount: 14,
    closedDaysCount: 0,
    businessQrCount: 19,
    totalBusinessInflowCount: 21,
    sequenceCounter: 100,
    swipeQueue: [
      {
        id: "swipe-beef-morning",
        direction: "OUTFLOW",
        amountMinor: "8500000",
        counterpartyName: "Thịt bò & bánh phở mối sáng",
        bankNarrative: "VCB IBFT thanh toan thit bo tuoi",
        occurredAt: "2026-11-18T05:45:00.000Z",
        aiSuggestedCategory: "BUSINESS_EXPENSE",
        aiConfidencePercent: 96,
        aiReason: "NCC nguyên liệu định kỳ mỗi sáng",
      },
      {
        id: "swipe-ila-tuition",
        direction: "OUTFLOW",
        amountMinor: "4200000",
        counterpartyName: "Trung tâm Anh ngữ ILA",
        bankNarrative: "Dong hoc phi tieng Anh cho be",
        occurredAt: "2026-11-18T08:15:00.000Z",
        aiSuggestedCategory: "PERSONAL",
        aiConfidencePercent: 98,
        aiReason: "Chi tiêu gia đình - tự động che khỏi hồ sơ vay",
      },
      {
        id: "swipe-catering-saoviet",
        direction: "INFLOW",
        amountMinor: "22000000",
        counterpartyName: "Công ty TNHH Sự Kiện Sao Việt",
        bankNarrative: "Dat tiec pho hoi thao 250 suat",
        occurredAt: "2026-11-18T10:30:00.000Z",
        aiSuggestedCategory: "BUSINESS_REVENUE",
        aiConfidencePercent: 94,
        aiReason: "Đơn đặt tiệc lớn - chạm ngưỡng 1 tỷ NĐ 141/2026",
      },
    ],
    recentLedger: [
      {
        id: "ledger-seed-1",
        direction: "INFLOW",
        amountMinor: "195000",
        category: "BUSINESS_REVENUE",
        label: "VietQR Quầy 01: 3 tô phở đặc biệt",
        note: "Tự động tách 4.5% vào Quỹ Thuế an toàn",
        taxReservedMinor: "8775",
        occurredAt: "2026-11-18T09:12:00.000Z",
      },
      {
        id: "ledger-seed-2",
        direction: "INFLOW",
        amountMinor: "14500",
        category: "OVERNIGHT_YIELD",
        label: "Lãi qua đêm Quỹ Thuế (3.5%/năm)",
        note: "Tài khoản gốc Vietcombank sinh lời tự động",
        occurredAt: "2026-11-17T23:59:00.000Z",
      },
      {
        id: "ledger-seed-3",
        direction: "OUTFLOW",
        amountMinor: "3100000",
        category: "BUSINESS_EXPENSE",
        label: "Hóa đơn điện nước & gas bếp phở",
        note: "Chứng từ hợp lệ khấu trừ Cách 2 NĐ 141/2026",
        occurredAt: "2026-11-17T16:40:00.000Z",
      },
    ],
    loanOffers: [
      {
        id: "offer-vpbank-sme",
        lenderName: "VPBank SME",
        productName: "Vay Tín Chấp Hộ Kinh Doanh Sổ Sạch",
        maxAmountMinor: "150000000",
        annualInterestRatePercent: 9.2,
        tenorMonths: 12,
        reviewerNote:
          "Phê duyệt tự động qua SHA-256 Credit Passport • Giải ngân 5 phút",
        status: "AVAILABLE",
      },
      {
        id: "offer-techcombank-fast",
        lenderName: "Techcombank FastCredit",
        productName: "Hạn Mức Vốn Lưu Động VietQR",
        maxAmountMinor: "200000000",
        annualInterestRatePercent: 8.8,
        tenorMonths: 18,
        reviewerNote: "Ưu đãi lãi suất cho hộ F&B có tỷ lệ QR sạch trên 85%",
        status: "AVAILABLE",
      },
      {
        id: "offer-mb-biz",
        lenderName: "MB Biz",
        productName: "Thấu Chi Quầy Hàng Số TT64",
        maxAmountMinor: "100000000",
        annualInterestRatePercent: 9.5,
        tenorMonths: 6,
        reviewerNote: "Không tài sản đảm bảo • Miễn phí tất toán trước hạn",
        status: "AVAILABLE",
      },
    ],
  };
}

export class FallbackValidationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
  }
}

export function createFallbackMerchantStore() {
  let state = buildSeedState();

  function nextId(prefix: string): string {
    state.sequenceCounter += 1;
    return `${prefix}-${state.sequenceCounter}`;
  }

  function snapshot(): MerchantDemoState {
    const tax = computeDecree141Tax(
      state.merchant.sector,
      state.ytdGrossRevenue,
      state.ytdDeductibleExpense,
    );
    const creditPassport = computeCreditPassport(state);

    return {
      merchant: { ...state.merchant },
      pots: {
        netPocketMinor: state.netPocket.toString(),
        taxReserveMinor: state.taxReserve.toString(),
        workingCapitalMinor: state.workingCapital.toString(),
        personalMinor: state.personal.toString(),
        accruedYieldMinor: state.accruedYield.toString(),
      },
      tax,
      creditPassport,
      swipeQueue: state.swipeQueue.map((item) => ({ ...item })),
      recentLedger: state.recentLedger.slice(0, 12).map((item) => ({ ...item })),
      loanOffers: state.loanOffers.map((item) => ({ ...item })),
    };
  }

  function applyBusinessRevenueInflow(
    amount: bigint,
    label: string,
    note?: string,
    isQr = true,
  ) {
    const rates = SECTOR_RATES[state.merchant.sector];
    const totalRateBps = rates.vatRateBps + rates.pitRateBps;
    const taxReserved = (amount * totalRateBps) / BPS_DENOMINATOR;
    const netPocketDelta = amount - taxReserved;

    state.ytdGrossRevenue += amount;
    state.netPocket += netPocketDelta;
    state.taxReserve += taxReserved;
    state.totalBusinessInflowCount += 1;
    if (isQr) {
      state.businessQrCount += 1;
    }

    state.recentLedger.unshift({
      id: nextId("ledger"),
      direction: "INFLOW",
      amountMinor: amount.toString(),
      category: "BUSINESS_REVENUE",
      label,
      note:
        note ??
        `Thực bỏ túi ${formatVnd(netPocketDelta)} • Đã cất Quỹ Thuế ${formatVnd(taxReserved)}`,
      taxReservedMinor: taxReserved.toString(),
      occurredAt: new Date().toISOString(),
    });

    return { taxReserved, netPocketDelta };
  }

  return {
    getDemoState(): MerchantDemoState {
      return snapshot();
    },

    resetDemo(): { data: MerchantDemoState } {
      state = buildSeedState();
      return { data: snapshot() };
    },

    simulateVietQr(rawInput: unknown): {
      data: MerchantDemoState;
      notification: VietQrNotification;
    } {
      const parsed = simulateVietQrSchema.parse(rawInput);
      const beforeScore = computeCreditPassport(state).creditScore;
      const amount = parseMinorBigInt(parsed.amountMinor);
      const label = parsed.itemLabel
        ? `VietQR: ${parsed.itemLabel}`
        : "Thanh toán VietQR tại quầy";

      const { taxReserved, netPocketDelta } = applyBusinessRevenueInflow(
        amount,
        label,
        parsed.note,
        true,
      );

      const nextData = snapshot();
      const scoreDelta = Math.max(
        1,
        nextData.creditPassport.creditScore - beforeScore,
      );

      const notification: VietQrNotification = {
        headline: `+${formatVnd(amount)} -> Thực bỏ túi: ${formatVnd(netPocketDelta)} | Đã cất Quỹ Thuế: ${formatVnd(taxReserved)} | Điểm tín dụng tăng`,
        amountMinor: amount.toString(),
        netPocketMinor: netPocketDelta.toString(),
        taxReservedMinor: taxReserved.toString(),
        scoreDelta,
      };

      return { data: nextData, notification };
    },

    simulateBankTx(rawInput: unknown): { data: MerchantDemoState } {
      const parsed = simulateBankTxSchema.parse(rawInput);
      const suggested: SwipeClassification =
        parsed.aiSuggestedCategory ??
        (parsed.direction === "INFLOW"
          ? "BUSINESS_REVENUE"
          : "BUSINESS_EXPENSE");

      const reasonMap: Record<SwipeClassification, string> = {
        BUSINESS_REVENUE: "Dòng tiền thu bán hàng qua Open Banking AIS",
        BUSINESS_EXPENSE: "Chi phí đầu vào phục vụ kinh doanh có sao kê",
        PERSONAL: "Chi tiêu sinh hoạt cá nhân - tự động ẩn khỏi Ngân hàng",
      };

      const item: SwipeQueueItem = {
        id: nextId("swipe"),
        direction: parsed.direction,
        amountMinor: parsed.amountMinor,
        counterpartyName: parsed.counterpartyName,
        bankNarrative: parsed.bankNarrative,
        occurredAt: new Date().toISOString(),
        aiSuggestedCategory: suggested,
        aiConfidencePercent: suggested === "PERSONAL" ? 97 : 95,
        aiReason: reasonMap[suggested],
      };

      state.swipeQueue.unshift(item);
      return { data: snapshot() };
    },

    swipeTriage(
      itemId: string,
      rawInput: unknown,
    ): { data: MerchantDemoState } {
      const parsed = swipeTriageSchema.parse(rawInput);
      const index = state.swipeQueue.findIndex((item) => item.id === itemId);
      if (index === -1) {
        throw new FallbackValidationError(
          `Không tìm thấy giao dịch chờ phân loại: ${itemId}`,
          404,
        );
      }

      const [item] = state.swipeQueue.splice(index, 1);
      const amount = parseMinorBigInt(item.amountMinor);

      if (parsed.classification === "PERSONAL") {
        state.personalDataHiddenCount += 1;
        if (item.direction === "INFLOW") {
          state.personal += amount;
        } else {
          state.personal =
            state.personal > amount ? state.personal - amount : ZERO;
        }
        state.recentLedger.unshift({
          id: nextId("ledger"),
          direction: item.direction,
          amountMinor: amount.toString(),
          category: "PERSONAL",
          label: "Giao dịch cá nhân (Đã bật khiên ẩn 100%)",
          note: "Đã loại khỏi SHA-256 Credit Passport & báo cáo thuế",
          occurredAt: new Date().toISOString(),
        });
      } else if (parsed.classification === "BUSINESS_EXPENSE") {
        state.ytdDeductibleExpense += amount;
        state.workingCapital =
          state.workingCapital > amount ? state.workingCapital - amount : ZERO;
        state.recentLedger.unshift({
          id: nextId("ledger"),
          direction: "OUTFLOW",
          amountMinor: amount.toString(),
          category: "BUSINESS_EXPENSE",
          label: item.counterpartyName,
          note: `Chi phí hợp lý khấu trừ Cách 2 • ${item.bankNarrative}`,
          occurredAt: new Date().toISOString(),
        });
      } else {
        applyBusinessRevenueInflow(
          amount,
          item.counterpartyName,
          item.bankNarrative,
          false,
        );
      }

      return { data: snapshot() };
    },

    closeDay(): { data: MerchantDemoState; closeSummary: CloseDaySummary } {
      const yieldBase = state.taxReserve + state.workingCapital;
      const computedDailyYield =
        (yieldBase * BigInt(state.merchant.overnightYieldBps)) /
        BigInt("3650000");
      const yieldEarned =
        computedDailyYield > BigInt(12000)
          ? computedDailyYield
          : BigInt(18500);

      state.accruedYield += yieldEarned;
      state.taxReserve += yieldEarned;
      state.closedDaysCount += 1;

      state.recentLedger.unshift({
        id: nextId("ledger"),
        direction: "INFLOW",
        amountMinor: yieldEarned.toString(),
        category: "OVERNIGHT_YIELD",
        label: "Khóa sổ 23:59 • Cộng lãi qua đêm Quỹ Thuế (3.5%/năm)",
        note: "Đã đồng bộ chứng chỉ tín dụng SHA-256 mới",
        occurredAt: new Date().toISOString(),
      });

      const nextData = snapshot();
      return {
        data: nextData,
        closeSummary: {
          yieldEarnedMinor: yieldEarned.toString(),
          newCreditScore: nextData.creditPassport.creditScore,
          newPassportHash: nextData.creditPassport.sha256ProofHash,
        },
      };
    },

    updateSector(rawInput: unknown): { data: MerchantDemoState } {
      const parsed = updateSectorSchema.parse(rawInput);
      state.merchant.sector = parsed.sector;
      return { data: snapshot() };
    },

    createLoanOffer(rawInput: unknown): { data: MerchantDemoState } {
      const parsed = createLoanOfferSchema.parse(rawInput);
      const newOffer: LoanOfferItem = {
        id: nextId("offer"),
        lenderName: parsed.lenderName,
        productName: parsed.productName,
        maxAmountMinor: parsed.maxAmountMinor,
        annualInterestRatePercent: parsed.annualInterestRatePercent,
        tenorMonths: parsed.tenorMonths,
        reviewerNote: parsed.reviewerNote,
        status: "AVAILABLE",
      };
      state.loanOffers.unshift(newOffer);
      return { data: snapshot() };
    },

    acceptLoanOffer(offerId: string): { data: MerchantDemoState } {
      const offer = state.loanOffers.find((item) => item.id === offerId);
      if (!offer) {
        throw new FallbackValidationError(
          `Không tìm thấy gói vay: ${offerId}`,
          404,
        );
      }
      if (offer.status === "ACCEPTED") {
        return { data: snapshot() };
      }

      offer.status = "ACCEPTED";
      const principal = parseMinorBigInt(offer.maxAmountMinor);
      state.workingCapital += principal;

      state.recentLedger.unshift({
        id: nextId("ledger"),
        direction: "INFLOW",
        amountMinor: principal.toString(),
        category: "LOAN_DISBURSEMENT",
        label: `Giải ngân tín chấp: ${offer.lenderName} (${offer.productName})`,
        note: `Lãi suất ${offer.annualInterestRatePercent}%/năm • Kỳ hạn ${offer.tenorMonths} tháng`,
        occurredAt: new Date().toISOString(),
      });

      return { data: snapshot() };
    },
  };
}

type FallbackStoreInstance = ReturnType<typeof createFallbackMerchantStore>;

const globalForMerchantFallback = globalThis as unknown as {
  __merchantFallbackStore?: FallbackStoreInstance;
};

export function getSharedFallbackMerchantStore(): FallbackStoreInstance {
  if (!globalForMerchantFallback.__merchantFallbackStore) {
    globalForMerchantFallback.__merchantFallbackStore =
      createFallbackMerchantStore();
  }
  return globalForMerchantFallback.__merchantFallbackStore;
}

function parseJsonBody(rawBody?: string): unknown {
  if (!rawBody || rawBody.trim().length === 0) {
    return {};
  }
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new FallbackValidationError("Body JSON không hợp lệ", 400);
  }
}

export function handleFallbackMerchantRequest(
  method: string,
  slug: string[],
  rawBody?: string,
): { status: number; body: Record<string, unknown> } {
  const store = getSharedFallbackMerchantStore();
  const routeKey = `${method.toUpperCase()} ${slug.join("/")}`;

  try {
    if (routeKey === "GET demo-state") {
      return { status: 200, body: { data: store.getDemoState() } };
    }
    if (routeKey === "POST simulate/vietqr") {
      return {
        status: 200,
        body: store.simulateVietQr(parseJsonBody(rawBody)),
      };
    }
    if (routeKey === "POST simulate/bank-tx") {
      return {
        status: 200,
        body: store.simulateBankTx(parseJsonBody(rawBody)),
      };
    }
    if (
      method.toUpperCase() === "POST" &&
      slug.length === 2 &&
      slug[0] === "swipe-triage"
    ) {
      return {
        status: 200,
        body: store.swipeTriage(slug[1], parseJsonBody(rawBody)),
      };
    }
    if (routeKey === "POST close-day") {
      return { status: 200, body: store.closeDay() };
    }
    if (routeKey === "POST sector") {
      return {
        status: 200,
        body: store.updateSector(parseJsonBody(rawBody)),
      };
    }
    if (routeKey === "POST loan-offers") {
      return {
        status: 201,
        body: store.createLoanOffer(parseJsonBody(rawBody)),
      };
    }
    if (
      method.toUpperCase() === "POST" &&
      slug.length === 3 &&
      slug[0] === "loan-offers" &&
      slug[2] === "accept"
    ) {
      return {
        status: 200,
        body: store.acceptLoanOffer(slug[1]),
      };
    }
    if (routeKey === "POST reset-demo") {
      return { status: 200, body: store.resetDemo() };
    }

    return {
      status: 404,
      body: { error: { message: `Không tìm thấy endpoint: ${routeKey}` } },
    };
  } catch (error) {
    if (error instanceof FallbackValidationError) {
      return {
        status: error.statusCode,
        body: { error: { message: error.message } },
      };
    }
    if (error instanceof z.ZodError) {
      return {
        status: 400,
        body: {
          error: {
            message: error.issues.map((issue) => issue.message).join("; "),
          },
        },
      };
    }
    return {
      status: 500,
      body: { error: { message: "Lỗi xử lý máy chủ dự phòng" } },
    };
  }
}
