const ZERO = BigInt(0);
const TEN_THOUSAND = BigInt(10000);

export function parseMinorBigInt(value: string | bigint): bigint {
  if (typeof value === "bigint") {
    return value;
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return ZERO;
  }
  return BigInt(trimmed);
}

export function formatVnd(value: string | bigint): string {
  const amount = parseMinorBigInt(value);
  const isNegative = amount < ZERO;
  const digits = (isNegative ? -amount : amount).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${isNegative ? "-" : ""}${grouped} ₫`;
}

export function formatSignedVnd(
  value: string | bigint,
  direction: "INFLOW" | "OUTFLOW",
): string {
  const amount = parseMinorBigInt(value);
  const absAmount = amount < ZERO ? -amount : amount;
  const formatted = formatVnd(absAmount);
  return direction === "INFLOW" ? `+${formatted}` : `-${formatted}`;
}

export function computeThresholdPercent(
  ytdGrossMinor: string,
  thresholdMinor = "1000000000",
): number {
  const gross = parseMinorBigInt(ytdGrossMinor);
  const threshold = parseMinorBigInt(thresholdMinor);
  if (threshold <= ZERO || gross <= ZERO) {
    return 0;
  }
  const basisPoints = (gross * TEN_THOUSAND) / threshold;
  return Number(basisPoints) / 100;
}
