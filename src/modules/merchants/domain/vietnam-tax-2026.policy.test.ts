import { describe, expect, it } from "vitest";

import { AppException } from "@/common/errors/app-exception";
import { Money } from "@/common/money/money";
import {
  APPROACHING_THRESHOLD_VND_MINOR,
  SECTOR_TAX_RATES,
  TAX_EXEMPT_THRESHOLD_VND_MINOR,
  computeMarginalTaxReserve,
  evaluateVietnamTax2026
} from "@/modules/merchants/domain/vietnam-tax-2026.policy";

describe("vietnam-tax-2026.policy", () => {
  it("defines Decree 141/2026/ND-CP thresholds and sector rates accurately", () => {
    expect(TAX_EXEMPT_THRESHOLD_VND_MINOR).toBe(1_000_000_000n);
    expect(APPROACHING_THRESHOLD_VND_MINOR).toBe(900_000_000n);
    expect(SECTOR_TAX_RATES).toEqual({
      RETAIL_GOODS: { vatRateBps: 100, pitRateBps: 50 },
      FNB_MANUFACTURING: { vatRateBps: 300, pitRateBps: 150 },
      SERVICES: { vatRateBps: 500, pitRateBps: 200 },
      PROPERTY_LEASING: { vatRateBps: 500, pitRateBps: 500 }
    });
  });

  it("marks revenue below 900M VND as EXEMPT_UNDER_1B with zero tax", () => {
    const result = evaluateVietnamTax2026({
      sector: "RETAIL_GOODS",
      ytdGrossRevenue: Money.vnd(750_000_000n),
      ytdDeductibleExpense: Money.vnd(500_000_000n)
    });

    expect(result.status).toBe("EXEMPT_UNDER_1B");
    expect(result.recommendedMethod).toBe("EXEMPT");
    expect(result.method1Total.minorUnits).toBe(0n);
    expect(result.method2Total.minorUnits).toBe(0n);
    expect(result.legalTaxSaved.minorUnits).toBe(0n);
  });

  it("marks revenue between 900M and 1B VND inclusive as APPROACHING_1B with EXEMPT method", () => {
    const at985M = evaluateVietnamTax2026({
      sector: "FNB_MANUFACTURING",
      ytdGrossRevenue: Money.vnd("985000000"),
      ytdDeductibleExpense: Money.vnd("640000000")
    });

    expect(at985M.status).toBe("APPROACHING_1B");
    expect(at985M.recommendedMethod).toBe("EXEMPT");
    expect(at985M.toView()).toEqual({
      status: "APPROACHING_1B",
      thresholdMinor: "1000000000",
      ytdGrossRevenueMinor: "985000000",
      ytdDeductibleExpenseMinor: "640000000",
      vatRateBps: 300,
      pitRateBps: 150,
      method1RevenueRatioTaxMinor: "0",
      method2NetIncomeTaxMinor: "0",
      recommendedMethod: "EXEMPT",
      legalTaxSavedMinor: "0"
    });

    const exact1B = evaluateVietnamTax2026({
      sector: "FNB_MANUFACTURING",
      ytdGrossRevenue: Money.vnd("1000000000"),
      ytdDeductibleExpense: Money.vnd("640000000")
    });
    expect(exact1B.status).toBe("APPROACHING_1B");
    expect(exact1B.recommendedMethod).toBe("EXEMPT");
    expect(exact1B.method1Total.minorUnits).toBe(0n);
    expect(exact1B.method2Total.minorUnits).toBe(0n);
  });

  it("recommends REVENUE_RATIO over 1B VND when excess revenue PIT is lower than 15% net income PIT", () => {
    const result = evaluateVietnamTax2026({
      sector: "FNB_MANUFACTURING",
      ytdGrossRevenue: Money.vnd("1007000000"),
      ytdDeductibleExpense: Money.vnd("640000000")
    });

    expect(result.status).toBe("TAXABLE_OVER_1B");
    expect(result.method1Vat.minorUnits).toBe(30_210_000n);
    expect(result.method1Pit.minorUnits).toBe(105_000n);
    expect(result.method1Total.minorUnits).toBe(30_315_000n);
    expect(result.method2Vat.minorUnits).toBe(30_210_000n);
    expect(result.method2Pit.minorUnits).toBe(55_050_000n);
    expect(result.method2Total.minorUnits).toBe(85_260_000n);
    expect(result.recommendedMethod).toBe("REVENUE_RATIO");
    expect(result.legalTaxSaved.minorUnits).toBe(54_945_000n);
  });

  it("recommends NET_INCOME_DEDUCTION when documented expenses make 15% net income PIT cheaper", () => {
    const result = evaluateVietnamTax2026({
      sector: "PROPERTY_LEASING",
      ytdGrossRevenue: Money.vnd("2000000000"),
      ytdDeductibleExpense: Money.vnd("1900000000")
    });

    expect(result.status).toBe("TAXABLE_OVER_1B");
    expect(result.method1Vat.minorUnits).toBe(100_000_000n);
    expect(result.method1Pit.minorUnits).toBe(50_000_000n);
    expect(result.method1Total.minorUnits).toBe(150_000_000n);
    expect(result.method2Vat.minorUnits).toBe(100_000_000n);
    expect(result.method2Pit.minorUnits).toBe(15_000_000n);
    expect(result.method2Total.minorUnits).toBe(115_000_000n);
    expect(result.recommendedMethod).toBe("NET_INCOME_DEDUCTION");
    expect(result.legalTaxSaved.minorUnits).toBe(35_000_000n);
  });

  it("clamps net income to zero when deductible expenses exceed gross revenue", () => {
    const result = evaluateVietnamTax2026({
      sector: "SERVICES",
      ytdGrossRevenue: Money.vnd("1200000000"),
      ytdDeductibleExpense: Money.vnd("1350000000")
    });

    expect(result.method2Pit.minorUnits).toBe(0n);
    expect(result.method2Total.minorUnits).toBe(60_000_000n);
    expect(result.method1Total.minorUnits).toBe(64_000_000n);
    expect(result.recommendedMethod).toBe("NET_INCOME_DEDUCTION");
    expect(result.legalTaxSaved.minorUnits).toBe(4_000_000n);
  });

  it("computes marginal tax reserve cleanly across exempt, approaching 1B, crossing 1B, and over 1B", () => {
    const under900M = computeMarginalTaxReserve({
      sector: "FNB_MANUFACTURING",
      previousYtdGrossRevenue: Money.vnd("500000000"),
      ytdDeductibleExpense: Money.vnd("300000000"),
      inflowAmount: Money.vnd("130000")
    });
    expect(under900M.minorUnits).toBe(0n);

    const approaching1B = computeMarginalTaxReserve({
      sector: "FNB_MANUFACTURING",
      previousYtdGrossRevenue: Money.vnd("985000000"),
      ytdDeductibleExpense: Money.vnd("640000000"),
      inflowAmount: Money.vnd("130000")
    });
    expect(approaching1B.minorUnits).toBe(5_850n);

    const crossing1B = computeMarginalTaxReserve({
      sector: "FNB_MANUFACTURING",
      previousYtdGrossRevenue: Money.vnd("985000000"),
      ytdDeductibleExpense: Money.vnd("640000000"),
      inflowAmount: Money.vnd("22000000")
    });
    expect(crossing1B.minorUnits).toBe(990_000n);

    const over1B = computeMarginalTaxReserve({
      sector: "FNB_MANUFACTURING",
      previousYtdGrossRevenue: Money.vnd("1007000000"),
      ytdDeductibleExpense: Money.vnd("640000000"),
      inflowAmount: Money.vnd("130000")
    });
    expect(over1B.minorUnits).toBe(5_850n);
  });

  it("rejects non-VND or negative money inputs", () => {
    expect(() =>
      evaluateVietnamTax2026({
        sector: "FNB_MANUFACTURING",
        ytdGrossRevenue: Money.fromMinorUnits("USD", 1000n),
        ytdDeductibleExpense: Money.vnd(0n)
      })
    ).toThrow(AppException);

    expect(() =>
      evaluateVietnamTax2026({
        sector: "FNB_MANUFACTURING",
        ytdGrossRevenue: Money.vnd(-1n),
        ytdDeductibleExpense: Money.vnd(0n)
      })
    ).toThrow(AppException);
  });
});
