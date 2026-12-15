export type MomoMerchantOperation = "AUTO_CAPTURE" | "AUTHORIZE_CAPTURE" | "REFUND";
export type MomoMerchantResult = "PENDING" | "AUTHORIZED" | "SUCCEEDED" | "FAILED" | "VERIFY";

const processing = new Set([1000, 7000, 7002]);
const paymentDeclines = new Set([1001, 1002, 1003, 1004, 1005, 1006, 1007, 1017, 1026, 4001, 4002, 4100]);
const refundDeclines = new Set([1080, 1081, 1088]);

export function classifyMomoMerchantResult(operation: MomoMerchantOperation, resultCode: number): MomoMerchantResult {
  if (resultCode === 0) return "SUCCEEDED";
  if (resultCode === 9000) {
    if (operation === "REFUND") return "VERIFY";
    return operation === "AUTO_CAPTURE" ? "SUCCEEDED" : "AUTHORIZED";
  }
  if (processing.has(resultCode)) return "PENDING";
  if ((operation === "REFUND" ? refundDeclines : paymentDeclines).has(resultCode)) return "FAILED";
  return "VERIFY";
}
