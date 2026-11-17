import { beforeEach, describe, expect, it } from "vitest";

import { AppException } from "@/common/errors/app-exception";
import { InMemoryMerchantsRepository } from "@/modules/merchants/in-memory-merchants.repository";
import { MerchantsService } from "@/modules/merchants/merchants.service";

describe("MerchantsService", () => {
  let service: MerchantsService;

  beforeEach(() => {
    service = new MerchantsService(new InMemoryMerchantsRepository());
  });

  it("seeds Phở Gia Truyền Bà Tư at 985M VND approaching 1B threshold with 3 swipe items and 3 loan offers", () => {
    const state = service.getDemoState();

    expect(state.merchant).toEqual({
      id: "merchant-pho-ba-tu",
      businessName: "Phở Gia Truyền Bà Tư",
      ownerName: "Nguyễn Thị Tư",
      taxCode: "8129405812-001",
      sector: "FNB_MANUFACTURING",
      linkedBankName: "Vietcombank (Open API TT64)",
      linkedAccountMasked: "**** 8868 (Non-Custodial)",
      qrCounterCode: "VIETQR|VCB|PHO-BA-TU|QUAY-01",
      overnightYieldBps: 350
    });
    expect(state.pots).toEqual({
      netPocketMinor: "84200000",
      taxReserveMinor: "14800000",
      workingCapitalMinor: "45000000",
      personalMinor: "28500000",
      accruedYieldMinor: "412000"
    });
    expect(state.tax.status).toBe("APPROACHING_1B");
    expect(state.tax.ytdGrossRevenueMinor).toBe("985000000");
    expect(state.tax.ytdDeductibleExpenseMinor).toBe("640000000");
    expect(state.creditPassport.personalDataHiddenCount).toBe(14);
    expect(state.swipeQueue).toHaveLength(3);
    expect(state.loanOffers).toHaveLength(3);
    expect(state.loanOffers.map((offer) => offer.lenderName)).toEqual([
      "VPBank SME",
      "Techcombank FastCredit",
      "MB Biz"
    ]);
  });

  it("splits incoming VietQR payment into netPocket and taxReserve with exact BigInt math and positive scoreDelta", () => {
    const result = service.simulateVietQr({
      amountMinor: "130000",
      itemLabel: "2 tô phở tái nạm"
    });

    expect(result.notification.taxReservedMinor).toBe("5850");
    expect(result.notification.netPocketMinor).toBe("124150");
    expect(result.notification.scoreDelta).toBeGreaterThanOrEqual(1);
    expect(result.data.pots.netPocketMinor).toBe("84324150");
    expect(result.data.pots.taxReserveMinor).toBe("14805850");
    expect(result.data.tax.ytdGrossRevenueMinor).toBe("985130000");
  });

  it("triages swipe queue items: hides PERSONAL from SHA-256 passport and triggers Decree 141/2026 comparison when crossing 1B", () => {
    const initial = service.getDemoState();
    const personalItem = initial.swipeQueue.find((item) => item.aiSuggestedCategory === "PERSONAL");
    const expenseItem = initial.swipeQueue.find((item) => item.aiSuggestedCategory === "BUSINESS_EXPENSE");
    const cateringItem = initial.swipeQueue.find((item) => item.aiSuggestedCategory === "BUSINESS_REVENUE");

    expect(personalItem).toBeDefined();
    expect(expenseItem).toBeDefined();
    expect(cateringItem).toBeDefined();

    const afterPersonal = service.swipeTriage(personalItem!.id, { classification: "PERSONAL" }).data;
    expect(afterPersonal.creditPassport.personalDataHiddenCount).toBe(15);
    expect(afterPersonal.creditPassport.sha256ProofHash).toBe(initial.creditPassport.sha256ProofHash);
    expect(afterPersonal.pots.personalMinor).toBe("24300000");

    const afterExpense = service.swipeTriage(expenseItem!.id, { classification: "BUSINESS_EXPENSE" }).data;
    expect(afterExpense.tax.ytdDeductibleExpenseMinor).toBe("648500000");
    expect(afterExpense.pots.workingCapitalMinor).toBe("36500000");
    expect(afterExpense.creditPassport.sha256ProofHash).not.toBe(initial.creditPassport.sha256ProofHash);

    const afterCrossing1B = service.swipeTriage(cateringItem!.id, { classification: "BUSINESS_REVENUE" }).data;
    expect(afterCrossing1B.tax.status).toBe("TAXABLE_OVER_1B");
    expect(afterCrossing1B.tax.ytdGrossRevenueMinor).toBe("1007000000");
    expect(afterCrossing1B.tax.recommendedMethod).toBe("REVENUE_RATIO");
    expect(BigInt(afterCrossing1B.tax.legalTaxSavedMinor)).toBeGreaterThan(0n);
    expect(afterCrossing1B.swipeQueue).toHaveLength(0);
  });

  it("simulates Open Banking transactions with deterministic AI triage suggestions", () => {
    const afterOutflow = service.simulateBankTx({
      direction: "OUTFLOW",
      amountMinor: "3100000",
      counterpartyName: "Trường Mầm Non Hoa Mai",
      bankNarrative: "Dong hoc phi thang 11 cho be"
    }).data;
    expect(afterOutflow.swipeQueue[0]?.aiSuggestedCategory).toBe("PERSONAL");

    const afterInflow = service.simulateBankTx({
      direction: "INFLOW",
      amountMinor: "6500000",
      counterpartyName: "Công ty Du Lịch Á Châu",
      bankNarrative: "Thanh toan doan khach an sang"
    }).data;
    expect(afterInflow.swipeQueue[0]?.aiSuggestedCategory).toBe("BUSINESS_REVENUE");
  });

  it("closes the day by crediting overnight yield and refreshing the Credit Passport", () => {
    const before = service.getDemoState();
    const closed = service.closeDay();

    expect(BigInt(closed.closeSummary.yieldEarnedMinor)).toBeGreaterThan(0n);
    expect(closed.closeSummary.newCreditScore).toBeGreaterThan(before.creditPassport.creditScore);
    expect(closed.closeSummary.newPassportHash).toBe(closed.data.creditPassport.sha256ProofHash);
    expect(BigInt(closed.data.pots.accruedYieldMinor)).toBe(
      BigInt(before.pots.accruedYieldMinor) + BigInt(closed.closeSummary.yieldEarnedMinor)
    );
  });

  it("switches merchant sector, creates custom bank loan offers, accepts offers idempotently, and resets demo state", () => {
    const switched = service.updateSector({ sector: "SERVICES" }).data;
    expect(switched.merchant.sector).toBe("SERVICES");
    expect(switched.tax.vatRateBps).toBe(500);
    expect(switched.tax.pitRateBps).toBe(200);

    const withOffer = service.createLoanOffer({
      lenderName: "BIDV SmartSME",
      productName: "Hạn Mức Tín Chấp Hộ Kinh Doanh 2026",
      maxAmountMinor: "220000000",
      annualInterestRatePercent: 7.5,
      tenorMonths: 12,
      reviewerNote: "Duyệt thẳng theo SHA-256 Credit Passport"
    }).data;
    expect(withOffer.loanOffers).toHaveLength(4);
    const createdOffer = withOffer.loanOffers[0]!;
    expect(createdOffer.lenderName).toBe("BIDV SmartSME");

    const acceptedOnce = service.acceptLoanOffer(createdOffer.id).data;
    expect(acceptedOnce.pots.workingCapitalMinor).toBe("265000000");
    expect(acceptedOnce.loanOffers[0]?.status).toBe("ACCEPTED");

    const acceptedTwice = service.acceptLoanOffer(createdOffer.id).data;
    expect(acceptedTwice.pots.workingCapitalMinor).toBe("265000000");

    const reset = service.resetDemo().data;
    expect(reset.merchant.sector).toBe("FNB_MANUFACTURING");
    expect(reset.pots.workingCapitalMinor).toBe("45000000");
    expect(reset.loanOffers).toHaveLength(3);
  });

  it("throws 404 AppException when triaging unknown swipe item or accepting unknown loan offer", () => {
    expect(() => service.swipeTriage("missing-item", { classification: "PERSONAL" })).toThrow(AppException);
    expect(() => service.acceptLoanOffer("missing-offer")).toThrow(AppException);
  });
});
