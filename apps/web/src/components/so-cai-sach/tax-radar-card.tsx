import { CheckBadgeIcon, InvoiceContractIcon } from "@/components/so-cai-sach/icons";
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
  { label: string; chipClass: string; fillClass: string }
> = {
  EXEMPT_UNDER_1B: {
    label: "Dưới ngưỡng 1 tỷ · Miễn thuế",
    chipClass: "bg-money/10 text-money",
    fillClass: "bg-money",
  },
  APPROACHING_1B: {
    label: "Sát ngưỡng 1 tỷ · Chuẩn bị chứng từ",
    chipClass: "bg-warn/12 text-warn",
    fillClass: "bg-warn",
  },
  TAXABLE_OVER_1B: {
    label: "Vượt mốc 1 tỷ · Đang tối ưu NĐ 141",
    chipClass: "bg-accent/12 text-accent",
    fillClass: "bg-accent",
  },
};

export function TaxRadarCard({ tax }: TaxRadarCardProps) {
  const progressPercent = computeThresholdPercent(
    tax.ytdGrossRevenueMinor,
    tax.thresholdMinor,
  );
  const scaleRatio = Math.min(1, Math.max(0.02, progressPercent / 100));
  const meta = STATUS_META[tax.status];

  const grossBig = parseMinorBigInt(tax.ytdGrossRevenueMinor);
  const thresholdBig = parseMinorBigInt(tax.thresholdMinor);
  const zeroBig = BigInt(0);
  const remainingUnder1B =
    thresholdBig > grossBig ? thresholdBig - grossBig : zeroBig;
  const excessOver1B =
    grossBig > thresholdBig ? grossBig - thresholdBig : zeroBig;

  const isMethod1Optimal = tax.recommendedMethod === "REVENUE_RATIO";
  const isMethod2Optimal = tax.recommendedMethod === "NET_INCOME_DEDUCTION";

  return (
    <section
      aria-label="Radar Ngưỡng 1 Tỷ và Máy So Sánh Thuế Nghị Định 141/2026"
      className="panel-surface rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs text-muted">
            <InvoiceContractIcon className="size-3.5 text-ink-2" />
            <span>Nghị định 141/2026/NĐ-CP · So sánh nghĩa vụ thuế hợp pháp</span>
          </div>
          <h2 className="text-base font-semibold text-balance text-ink">
            Radar Ngưỡng 1 Tỷ/Năm &amp; Máy So Sánh Thuế Kép
          </h2>
        </div>

        <span
          className={cn(
            "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
            meta.chipClass,
          )}
        >
          {meta.label}
        </span>
      </div>

      <div className="mt-4 rounded-xl bg-soft/60 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-ink-2">
            Doanh thu lũy kế năm 2026
          </span>
          <div className="tabular-nums flex items-baseline gap-2 font-mono">
            <span className="text-base font-semibold text-ink">
              {formatVnd(tax.ytdGrossRevenueMinor)}
            </span>
            <span className="text-xs text-muted">
              / {formatVnd(tax.thresholdMinor)} ({progressPercent.toFixed(1)}%)
            </span>
          </div>
        </div>

        <div className="relative mt-3">
          <div
            aria-label="Tiến độ doanh thu so với ngưỡng 1 tỷ đồng"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={Math.round(Math.min(100, progressPercent))}
            className="h-2.5 w-full overflow-clip rounded-full bg-line-strong/45"
            role="progressbar"
          >
            <div
              className={cn(
                "h-full w-full origin-left rounded-full transition-transform duration-200 ease-out",
                meta.fillClass,
              )}
              style={{ transform: `scaleX(${scaleRatio})` }}
            />
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1 left-[85%] h-4.5 w-px bg-ink/35"
            title="Mốc cảnh báo 850.000.000 ₫"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="tabular-nums">
            Chi phí KD hợp lệ đã lưu sổ:{" "}
            <strong className="font-mono font-medium text-ink-2">
              {formatVnd(tax.ytdDeductibleExpenseMinor)}
            </strong>
          </span>
          <span className="tabular-nums font-mono text-ink-2">
            {excessOver1B > zeroBig
              ? `Phần vượt ngưỡng 1 tỷ: +${formatVnd(excessOver1B)}`
              : `Còn cách mốc 1 tỷ: ${formatVnd(remainingUnder1B)}`}
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div
          className={cn(
            "flex flex-col justify-between rounded-xl border p-4",
            isMethod1Optimal
              ? "border-money/35 bg-money/[.05]"
              : "border-line bg-card",
          )}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-ink-2">
                Cách 1 · Tỷ lệ doanh thu vượt ngưỡng
              </h3>
              {isMethod1Optimal && (
                <span className="inline-flex items-center gap-1 rounded-md bg-money/12 px-2 py-0.5 font-mono text-[11px] font-medium text-money">
                  <CheckBadgeIcon className="size-3" />
                  Tối ưu nhất
                </span>
              )}
            </div>
            <p className="tabular-nums mt-2 font-mono text-2xl font-semibold text-ink">
              {formatVnd(tax.method1RevenueRatioTaxMinor)}
            </p>
          </div>
          <p className="mt-2 text-xs text-pretty text-muted">
            GTGT {(tax.vatRateBps / 100).toFixed(1)}% trên tổng doanh thu + TNCN{" "}
            {(tax.pitRateBps / 100).toFixed(1)}% trên phần vượt 1.000.000.000 ₫.
          </p>
        </div>

        <div
          className={cn(
            "flex flex-col justify-between rounded-xl border p-4",
            isMethod2Optimal
              ? "border-money/35 bg-money/[.05]"
              : "border-line bg-card",
          )}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-ink-2">
                Cách 2 · Doanh thu trừ Chi phí hợp lý
              </h3>
              {isMethod2Optimal && (
                <span className="inline-flex items-center gap-1 rounded-md bg-money/12 px-2 py-0.5 font-mono text-[11px] font-medium text-money">
                  <CheckBadgeIcon className="size-3" />
                  Tối ưu nhất
                </span>
              )}
            </div>
            <p className="tabular-nums mt-2 font-mono text-2xl font-semibold text-ink">
              {formatVnd(tax.method2NetIncomeTaxMinor)}
            </p>
          </div>
          <p className="mt-2 text-xs text-pretty text-muted">
            GTGT {(tax.vatRateBps / 100).toFixed(1)}% trên tổng doanh thu + TNCN
            15% trên thu nhập ròng sau khấu trừ chi phí.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-soft/45 px-4 py-2.5 text-xs">
        {tax.status === "TAXABLE_OVER_1B" ? (
          <>
            <span className="font-medium text-ink">
              Tiết kiệm thuế hợp pháp nhờ giữ sổ sạch!
            </span>
            <span className="tabular-nums font-mono text-sm font-semibold text-money">
              Chênh lệch giảm ngay: {formatVnd(tax.legalTaxSavedMinor)}
            </span>
          </>
        ) : (
          <>
            <span className="text-muted">
              Đang trong vùng miễn thuế (≤ 1.000.000.000 ₫/năm). Chạy kịch bản
              Đơn tiệc công ty (+22.000.000 ₫) ở cột phải để kiểm chứng so sánh.
            </span>
            <span className="tabular-nums font-mono font-medium text-ink-2">
              Thuế phải nộp: 0 ₫
            </span>
          </>
        )}
      </div>
    </section>
  );
}
