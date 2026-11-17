import { describe, expect, it } from "vitest";

import { Money } from "@/common/money/money";
import {
  NHNN_SANDBOX_BADGE,
  computeCreditPassport,
  type CreditPassportInput
} from "@/modules/merchants/domain/credit-passport.policy";

function makeBasePassportInput(overrides: Partial<CreditPassportInput> = {}): CreditPassportInput {
  return {
    merchantId: "merchant-pho-ba-tu",
    taxCode: "8129405812-001",
    sector: "FNB_MANUFACTURING",
    ytdGrossRevenue: Money.vnd("985000000"),
    ytdDeductibleExpense: Money.vnd("640000000"),
    taxReserve: Money.vnd("14800000"),
    recommendedTaxLiability: Money.vnd("0"),
    taxStatus: "APPROACHING_1B",
    verifiedQrInflow: Money.vnd("896350000"),
    totalBusinessInflow: Money.vnd("985000000"),
    verifiedQrCount: 4,
    triagedBusinessCount: 3,
    closedDaysCount: 1,
    personalDataHiddenCount: 14,
    transactions: [
      {
        id: "tx-biz-1",
        direction: "INFLOW",
        amountMinor: 130_000n,
        category: "BUSINESS_REVENUE",
        label: "Khách quét VietQR: 2 tô phở"
      },
      {
        id: "tx-personal-1",
        direction: "OUTFLOW",
        amountMinor: 4_200_000n,
        category: "PERSONAL",
        label: "Trung tâm Anh ngữ ILA",
        note: "Dong hoc phi tieng Anh cho be"
      }
    ],
    generatedAt: "2026-11-18T00:00:00.000Z",
    ...overrides
  };
}

describe("credit-passport.policy", () => {
  it("computes bounded creditScore, A_PRIME tier, VND limit string, and NHNN sandbox badge", () => {
    const passport = computeCreditPassport(makeBasePassportInput());

    expect(passport.creditScore).toBeGreaterThanOrEqual(740);
    expect(passport.creditScore).toBeLessThanOrEqual(850);
    expect(passport.tier).toBe("A_PRIME");
    expect(passport.sandboxBadge).toBe(NHNN_SANDBOX_BADGE);
    expect(passport.cleanQrRatioPercent).toBe(91);
    expect(passport.personalDataHiddenCount).toBe(14);
    expect(passport.eligibleUnsecuredLimitMinor).toMatch(/^\d+$/);
    expect(BigInt(passport.eligibleUnsecuredLimitMinor)).toBeGreaterThanOrEqual(300_000_000n);
    expect(passport.sha256ProofHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("excludes 100% of PERSONAL narratives, counterparties, and amounts from sha256ProofHash", () => {
    const passportA = computeCreditPassport(
      makeBasePassportInput({
        personalDataHiddenCount: 14,
        transactions: [
          {
            id: "tx-biz-1",
            direction: "INFLOW",
            amountMinor: 130_000n,
            category: "BUSINESS_REVENUE",
            label: "VietQR Phở tái nạm"
          },
          {
            id: "tx-personal-secret-1",
            direction: "OUTFLOW",
            amountMinor: 4_200_000n,
            category: "PERSONAL",
            label: "Trung tâm Anh ngữ ILA",
            note: "Dong hoc phi tieng Anh cho be"
          }
        ]
      })
    );

    const passportB = computeCreditPassport(
      makeBasePassportInput({
        personalDataHiddenCount: 99,
        transactions: [
          {
            id: "tx-biz-1",
            direction: "INFLOW",
            amountMinor: 130_000n,
            category: "BUSINESS_REVENUE",
            label: "VietQR Phở tái nạm"
          },
          {
            id: "tx-personal-secret-999",
            direction: "OUTFLOW",
            amountMinor: 88_000_000n,
            category: "PERSONAL",
            label: "Bệnh viện Quốc tế & Siêu thị gia đình",
            note: "Chi tieu doi tu nhay cam khong chia se cho ngan hang"
          }
        ]
      })
    );

    expect(passportA.sha256ProofHash).toBe(passportB.sha256ProofHash);

    const passportChangedBusiness = computeCreditPassport(
      makeBasePassportInput({
        ytdGrossRevenue: Money.vnd("1007000000"),
        totalBusinessInflow: Money.vnd("1007000000")
      })
    );

    expect(passportChangedBusiness.sha256ProofHash).not.toBe(passportA.sha256ProofHash);
  });

  it("maps tiers accurately across C_BUILDING, B_GROWTH, and A_PRIME", () => {
    const building = computeCreditPassport(
      makeBasePassportInput({
        ytdGrossRevenue: Money.vnd("80000000"),
        ytdDeductibleExpense: Money.vnd("76000000"),
        taxReserve: Money.vnd("0"),
        taxStatus: "EXEMPT_UNDER_1B",
        verifiedQrInflow: Money.vnd("15000000"),
        totalBusinessInflow: Money.vnd("80000000"),
        verifiedQrCount: 0,
        triagedBusinessCount: 0,
        closedDaysCount: 0
      })
    );
    expect(building.creditScore).toBeGreaterThanOrEqual(300);
    expect(building.creditScore).toBeLessThan(640);
    expect(building.tier).toBe("C_BUILDING");

    const growth = computeCreditPassport(
      makeBasePassportInput({
        ytdGrossRevenue: Money.vnd("500000000"),
        ytdDeductibleExpense: Money.vnd("380000000"),
        taxReserve: Money.vnd("4000000"),
        taxStatus: "EXEMPT_UNDER_1B",
        verifiedQrInflow: Money.vnd("320000000"),
        totalBusinessInflow: Money.vnd("500000000"),
        verifiedQrCount: 1,
        triagedBusinessCount: 1,
        closedDaysCount: 0
      })
    );
    expect(growth.creditScore).toBeGreaterThanOrEqual(640);
    expect(growth.creditScore).toBeLessThan(740);
    expect(growth.tier).toBe("B_GROWTH");
  });
});
