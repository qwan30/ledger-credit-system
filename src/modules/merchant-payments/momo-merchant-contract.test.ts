import { describe, expect, it } from "vitest";

import { classifyMomoMerchantResult } from "./momo-merchant-contract";

describe("MoMo merchant result code documentation", () => {
  it.each([1000, 7000, 7002])("keeps result %d pending for payment and refund", (resultCode) => {
    expect(classifyMomoMerchantResult("AUTO_CAPTURE", resultCode)).toBe("PENDING");
    expect(classifyMomoMerchantResult("REFUND", resultCode)).toBe("PENDING");
  });

  it("distinguishes a two-step authorization from a one-step captured payment", () => {
    expect(classifyMomoMerchantResult("AUTO_CAPTURE", 9000)).toBe("SUCCEEDED");
    expect(classifyMomoMerchantResult("AUTHORIZE_CAPTURE", 9000)).toBe("AUTHORIZED");
    expect(classifyMomoMerchantResult("REFUND", 9000)).toBe("VERIFY");
  });

  it("keeps duplicate and not-found results uncertain and recognizes documented refund failures", () => {
    for (const resultCode of [40, 41, 42, 99, 999999]) {
      expect(classifyMomoMerchantResult("AUTO_CAPTURE", resultCode)).toBe("VERIFY");
    }
    for (const resultCode of [1080, 1081, 1088]) {
      expect(classifyMomoMerchantResult("REFUND", resultCode)).toBe("FAILED");
    }
    expect(classifyMomoMerchantResult("REFUND", 0)).toBe("SUCCEEDED");
    expect(classifyMomoMerchantResult("AUTO_CAPTURE", 1006)).toBe("FAILED");
  });
});
