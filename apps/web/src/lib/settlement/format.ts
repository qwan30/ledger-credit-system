const locale = "vi-VN";
const integerFormat = new Intl.NumberFormat(locale);
const knownCurrencies = new Set(Intl.supportedValuesOf("currency"));

export function formatSettlementAmount(amountMinor: string, currency: string): string {
  const amount = BigInt(amountMinor);
  if (!knownCurrencies.has(currency)) {
    return `${integerFormat.format(amount)} ${currency} (đơn vị nhỏ nhất)`;
  }

  const { maximumFractionDigits } = new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions();
  const fractionDigits = maximumFractionDigits ?? 0;
  const scale = BigInt(10) ** BigInt(fractionDigits);
  const magnitude = amount < 0 ? -amount : amount;
  const sign = amount < 0 ? "-" : "";
  const whole = integerFormat.format(magnitude / scale);
  const fraction = fractionDigits > 0 ? `,${(magnitude % scale).toString().padStart(fractionDigits, "0")}` : "";
  return `${sign}${whole}${fraction} ${currency}`;
}
