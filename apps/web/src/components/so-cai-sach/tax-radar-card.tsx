import {
  computeThresholdPercent,
  formatVnd,
  parseMinorBigInt,
} from "@/lib/merchants/format";
import type { MerchantTaxState } from "@/lib/merchants/types";
import { cn } from "@/lib/utils";

interface TaxRadarCardProps {
  tax: MerchantTaxState;
}

const STATUS_META: Record<
  MerchantTaxState["status"],
  { label: string; badgeClass: string; barClass: string }
> = {
  EXEMPT_UNDER_1B: {
    label: "Miễn thuế dưới mốc 1 tỷ/năm",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    barClass: "bg-emerald-600",
  },
  APPROACHING_1B: {
    label: "Sát ngưỡng 1 tỷ/năm — Cảnh báo chuẩn bị chứng từ",
    badgeClass: "bg-amber-100 text-amber-950 border-amber-300",
    barClass: "bg-amber-500",
  },
  TAXABLE_OVER_1B: {
    label: "Đã vượt mốc 1 tỷ — Kích hoạt tối ưu thuế NĐ 141/2026",
    badgeClass: "bg-rose-100 text-rose-950 border-rose-300",
    barClass: "bg-emerald-700",
  },
};

export function TaxRadarCard({ tax }: TaxRadarCardProps) {
  const progressPercent = computeThresholdPercent(
    tax.ytdGrossRevenueMinor,
    tax.thresholdMinor,
  );
  const clampedWidth = Math.min(100, Math.max(2, progressPercent));
  const meta = STATUS_META[tax.status];

  const grossBig = parseMinorBigInt(tax.ytdGrossRevenueMinor);
  const thresholdBig = parseMinorBigInt(tax.thresholdMinor);
  const zeroBig = BigInt(0);
  const remainingUnder1B =
    thresholdBig > grossBig ? thresholdBig - grossBig : zeroBig;
  const excessOver1B = grossBig > thresholdBig ? grossBig - thresholdBig : zeroBig;

  const isMethod1Optimal = tax.recommendedMethod === "REVENUE_RATIO";
  const isMethod2Optimal = tax.recommendedMethod === "NET_INCOME_DEDUCTION";

  return (
    <section
      aria-label="Radar Ngưỡng 1 Tỷ và Máy So Sánh Thuế Nghị Định 141/2026"
      className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold tracking-wider text-emerald-800 uppercase">
            Nghị định 141/2026/NĐ-CP • Tối ưu thuế hộ kinh doanh
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">
            Radar Ngưỡng 1 Tỷ/Năm &amp; Máy So Sánh Thuế Kép
          </h2>
        </div>
        <span
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-semibold",
            meta.badgeClass,
          )}
        >
          {meta.label}
        </span>
      </div>

      <div className="mt-4 space-y-2 rounded-2xl border border-slate-100 bg-slate-50 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="font-medium text-slate-700">
            Doanh thu lũy kế năm 2026:
          </span>
          <span className="tabular-nums font-mono text-base font-bold text-slate-950">
            {formatVnd(tax.ytdGrossRevenueMinor)} /{" "}
            {formatVnd(tax.thresholdMinor)} ({progressPercent.toFixed(2)}%)
          </span>
        </div>

        <div
          aria-label="Tiến độ doanh thu so với ngưỡng 1 tỷ đồng"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(Math.min(100, progressPercent))}
          className="h-3.5 w-full overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
        >
          <div
            className={cn("h-full rounded-full transition-[width] duration-300", meta.barClass)}
            style={{ width: `${clampedWidth}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600">
          <span className="tabular-nums">
            Chi phí KD hợp lý đã lưu sổ:{" "}
            <strong className="font-semibold text-slate-900">
              {formatVnd(tax.ytdDeductibleExpenseMinor)}
            </strong>
          </span>
          <span className="tabular-nums">
            {excessOver1B > zeroBig
              ? `Phần vượt ngưỡng 1 tỷ: +${formatVnd(excessOver1B)}`
              : `Còn cách mốc 1 tỷ: ${formatVnd(remainingUnder1B)}`}
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div
          className={cn(
            "rounded-2xl border p-4",
            isMethod1Optimal
              ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
              : "border-slate-200 bg-white",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Cách 1 (% Doanh thu vượt 1 tỷ)
            </h3>
            {isMethod1Optimal && (
              <span className="rounded-md bg-emerald-700 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                TỐI ƯU NHẤT
              </span>
            )}
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-slate-950">
            {formatVnd(tax.method1RevenueRatioTaxMinor)}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            GTGT {(tax.vatRateBps / 100).toFixed(1)}% + TNCN{" "}
            {(tax.pitRateBps / 100).toFixed(1)}% tính trên phần doanh thu vượt
            1.000.000.000 ₫.
          </p>
        </div>

        <div
          className={cn(
            "rounded-2xl border p-4",
            isMethod2Optimal
              ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
              : "border-slate-200 bg-white",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Cách 2 (Doanh thu trừ Chi phí hợp lý)
            </h3>
            {isMethod2Optimal && (
              <span className="rounded-md bg-emerald-700 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                TỐI ƯU NHẤT
              </span>
            )}
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-slate-950">
            {formatVnd(tax.method2NetIncomeTaxMinor)}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            GTGT {(tax.vatRateBps / 100).toFixed(1)}% + 15% trên thu nhập ròng
            sau khi khấu trừ chứng từ chi phí hợp lệ.
          </p>
        </div>
      </div>

      <div
        className={cn(
          "mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm",
          tax.status === "TAXABLE_OVER_1B"
            ? "border-emerald-300 bg-emerald-950 text-emerald-50"
            : "border-amber-200 bg-amber-50 text-amber-950",
        )}
      >
        {tax.status === "TAXABLE_OVER_1B" ? (
          <>
            <span className="font-semibold">
              Tiết kiệm thuế hợp pháp nhờ giữ sổ sạch!
            </span>
            <span className="tabular-nums font-mono font-bold text-emerald-300">
              Chênh lệch giảm ngay: {formatVnd(tax.legalTaxSavedMinor)}
            </span>
          </>
        ) : (
          <>
            <span className="font-medium">
              Đang miễn thuế (≤ 1 tỷ đồng) — Hãy thử bấm &ldquo;🎉 Đơn tiệc công ty
              (+22.000.000 ₫)&rdquo; để xem máy so sánh kích hoạt!
            </span>
            <span className="tabular-nums font-mono text-xs font-semibold">
              Thuế hiện tại: 0 ₫
            </span>
          </>
        )}
      </div>
    </section>
  );
}
