import { describe, expect, it } from "vitest";

import { AppException } from "@/common/errors/app-exception";
import { parseSchema } from "@/common/http/parse-schema";
import {
  createLoanOfferSchema,
  loanOfferParamsSchema,
  simulateBankTxSchema,
  simulateVietQrSchema,
  swipeTriageBodySchema,
  swipeTriageParamsSchema,
  updateMerchantSectorSchema
} from "@/modules/merchants/merchants.schemas";

describe("merchants.schemas", () => {
  it("validates simulateVietQr requests and rejects float or zero VND strings", () => {
    const valid = parseSchema(simulateVietQrSchema, {
      amountMinor: "130000",
      itemLabel: "2 tô phở đặc biệt"
    });
    expect(valid.amountMinor).toBe("130000");

    expect(() => parseSchema(simulateVietQrSchema, { amountMinor: "130000.50" })).toThrow(AppException);
    expect(() => parseSchema(simulateVietQrSchema, { amountMinor: "0" })).toThrow(AppException);
    expect(() => parseSchema(simulateVietQrSchema, { amountMinor: "-5000" })).toThrow(AppException);
  });

  it("validates simulateBankTx, swipeTriage, sector, and loanOffers payloads", () => {
    const bankTx = parseSchema(simulateBankTxSchema, {
      direction: "OUTFLOW",
      amountMinor: "8500000",
      counterpartyName: "Thịt bò mối sáng",
      bankNarrative: "VCB IBFT thanh toan thit bo"
    });
    expect(bankTx.direction).toBe("OUTFLOW");

    expect(parseSchema(swipeTriageParamsSchema, { itemId: "swipe-1" }).itemId).toBe("swipe-1");
    expect(parseSchema(swipeTriageBodySchema, { classification: "PERSONAL" }).classification).toBe("PERSONAL");
    expect(parseSchema(updateMerchantSectorSchema, { sector: "SERVICES" }).sector).toBe("SERVICES");

    const offer = parseSchema(createLoanOfferSchema, {
      lenderName: "ACB SME",
      productName: "Gói Vốn Nhanh QR",
      maxAmountMinor: "200000000",
      annualInterestRatePercent: 8.2,
      tenorMonths: 12,
      reviewerNote: "Thẩm định qua Hộ Chiếu Tín Dụng"
    });
    expect(offer.maxAmountMinor).toBe("200000000");
    expect(parseSchema(loanOfferParamsSchema, { offerId: "offer-1" }).offerId).toBe("offer-1");
  });
});
