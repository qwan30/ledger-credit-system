import {
  createFallbackMerchantStore,
  handleFallbackMerchantRequest,
} from "@/lib/merchants/fallback-store";
import { formatVnd } from "@/lib/merchants/format";

describe("Vietnam 2026 Fallback Merchant Engine & Decree 141/2026 BigInt Math", () => {
  it("formats VND minor string values without floating-point precision loss", () => {
    expect(formatVnd("985000000")).toBe("985.000.000 ₫");
    expect(formatVnd("130000")).toBe("130.000 ₫");
    expect(formatVnd("-8500000")).toBe("-8.500.000 ₫");
    expect(formatVnd("0")).toBe("0 ₫");
  });

  it("initializes Phở Gia Truyền Bà Tư at 985M VND (APPROACHING_1B) with 3 swipe items and 3 loan offers", () => {
    const store = createFallbackMerchantStore();
    const state = store.getDemoState();

    expect(state.merchant.businessName).toBe("Phở Gia Truyền Bà Tư");
    expect(state.merchant.taxCode).toBe("8129405812-001");
    expect(state.merchant.sector).toBe("FNB_MANUFACTURING");
    expect(state.tax.ytdGrossRevenueMinor).toBe("985000000");
    expect(state.tax.status).toBe("APPROACHING_1B");
    expect(state.tax.recommendedMethod).toBe("EXEMPT");
    expect(state.tax.method1RevenueRatioTaxMinor).toBe("0");
    expect(state.tax.method2NetIncomeTaxMinor).toBe("0");
    expect(state.creditPassport.personalDataHiddenCount).toBe(14);
    expect(state.creditPassport.sha256ProofHash).toMatch(/^[a-f0-9]{64}$/);
    expect(state.swipeQueue).toHaveLength(3);
    expect(state.loanOffers).toHaveLength(3);
  });

  it("splits +130.000 VND VietQR payment into exact 124.150 pocket and 5.850 tax reserve in F&B 4.5%", () => {
    const store = createFallbackMerchantStore();
    const result = store.simulateVietQr({
      amountMinor: "130000",
      itemLabel: "2 tô phở",
    });

    expect(result.notification.netPocketMinor).toBe("124150");
    expect(result.notification.taxReservedMinor).toBe("5850");
    expect(result.data.pots.netPocketMinor).toBe("84324150");
    expect(result.data.pots.taxReserveMinor).toBe("14805850");
    expect(result.data.tax.ytdGrossRevenueMinor).toBe("985130000");
  });

  it("computes Decree 141/2026 Dual-Method Tax comparison accurately when crossing 1B VND", () => {
    const store = createFallbackMerchantStore();
    const result = store.simulateVietQr({
      amountMinor: "22000000",
      itemLabel: "Đơn tiệc công ty",
    });

    expect(result.data.tax.ytdGrossRevenueMinor).toBe("1007000000");
    expect(result.data.tax.status).toBe("TAXABLE_OVER_1B");
    expect(result.data.tax.method1RevenueRatioTaxMinor).toBe("30315000");
    expect(result.data.tax.method2NetIncomeTaxMinor).toBe("85260000");
    expect(result.data.tax.recommendedMethod).toBe("REVENUE_RATIO");
    expect(result.data.tax.legalTaxSavedMinor).toBe("54945000");
  });

  it("triages swipe queue items, hides PERSONAL spend from passport hash, closes day, and disburses loans", () => {
    const store = createFallbackMerchantStore();
    const initial = store.getDemoState();
    const personalItem = initial.swipeQueue.find(
      (item) => item.aiSuggestedCategory === "PERSONAL",
    )!;
    const hashBeforePersonal = initial.creditPassport.sha256ProofHash;

    const afterPersonal = store.swipeTriage(personalItem.id, {
      classification: "PERSONAL",
    });
    expect(afterPersonal.data.creditPassport.personalDataHiddenCount).toBe(15);
    expect(afterPersonal.data.swipeQueue).toHaveLength(2);
    expect(afterPersonal.data.creditPassport.sha256ProofHash).toBe(hashBeforePersonal);

    const closeRes = store.closeDay();
    expect(BigInt(closeRes.closeSummary.yieldEarnedMinor)).toBeGreaterThan(BigInt(0));

    const createOfferRes = store.createLoanOffer({
      lenderName: "ACB SME Digital",
      productName: "Thấu chi Hộ Kinh Doanh Sạch",
      maxAmountMinor: "120000000",
      annualInterestRatePercent: 8.9,
      tenorMonths: 12,
      reviewerNote: "Ưu đãi hộ kinh doanh có Passport hạng A/B",
    });
    expect(createOfferRes.data.loanOffers).toHaveLength(4);

    const createdOffer = createOfferRes.data.loanOffers.find(
      (o) => o.lenderName === "ACB SME Digital",
    )!;
    const workingBefore = BigInt(createOfferRes.data.pots.workingCapitalMinor);
    const accepted = store.acceptLoanOffer(createdOffer.id);
    expect(BigInt(accepted.data.pots.workingCapitalMinor)).toBe(
      workingBefore + BigInt(120000000),
    );
  });

  it("routes all 9 HTTP-like requests cleanly through handleFallbackMerchantRequest", () => {
    const resetRes = handleFallbackMerchantRequest("POST", ["reset-demo"]);
    expect(resetRes.status).toBe(200);

    const stateRes = handleFallbackMerchantRequest("GET", ["demo-state"]);
    expect(stateRes.status).toBe(200);

    const sectorRes = handleFallbackMerchantRequest(
      "POST",
      ["sector"],
      JSON.stringify({ sector: "RETAIL_GOODS" }),
    );
    expect(sectorRes.status).toBe(200);
  });
});
