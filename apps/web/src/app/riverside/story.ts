export const places = ["Sảnh chính", "Công viên", "Chợ ven sông", "Bến xe"] as const;
export type Stop = 0 | 1 | 2 | 3;

export const options = [
  { label: "Góp đủ", amount: 1_000_000 },
  { label: "Góp một nửa", amount: 500_000 },
  { label: "Chưa góp", amount: 0 },
] as const;

export const wallet = 4_500_000;
export const reserve = 500_000;
export const extra = 200_000;
export const bills = [
  ["Tiền nhà", 1_500_000],
  ["Ví trả sau", 600_000],
  ["Sinh hoạt", 1_400_000],
] as const;
export const committed = bills.reduce((sum, [, cost]) => sum + cost, 0);
const currency = new Intl.NumberFormat("vi-VN");
export const money = (value: number) => currency.format(value) + " ₫";

export function forecast(choice: number, unexpected: boolean) {
  const amount = options[choice].amount;
  const balance = wallet - committed - amount - (unexpected ? extra : 0);
  const gap = options[0].amount - amount;
  return { amount, balance, gap, shortfall: Math.max(0, reserve - balance) };
}
