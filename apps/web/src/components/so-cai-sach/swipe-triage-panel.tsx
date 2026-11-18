import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  BriefcaseCapitalIcon,
  CheckBadgeIcon,
  ShieldEyeOffIcon,
  SparkleAiIcon,
  WalletCleanIcon,
} from "@/components/so-cai-sach/icons";
import { formatSignedVnd } from "@/lib/merchants/format";
import type {
  LedgerCategory,
  RecentLedgerItem,
  SwipeClassification,
  SwipeQueueItem,
} from "@/lib/merchants/types";
import { cn } from "@/lib/utils";

interface SwipeTriagePanelProps {
  swipeQueue: SwipeQueueItem[];
  recentLedger: RecentLedgerItem[];
  onSwipe: (itemId: string, classification: SwipeClassification) => void;
  isPending: boolean;
}

const SUGGESTION_LABELS: Record<SwipeClassification, string> = {
  BUSINESS_REVENUE: "Doanh thu KD",
  BUSINESS_EXPENSE: "Chi phí KD hợp lý",
  PERSONAL: "Cá nhân (Ẩn đời tư)",
};

const LEDGER_CATEGORY_META: Record<
  LedgerCategory,
  { label: string; dotClass: string }
> = {
  BUSINESS_REVENUE: {
    label: "Doanh thu KD",
    dotClass: "bg-money",
  },
  BUSINESS_EXPENSE: {
    label: "Chi phí hợp lý",
    dotClass: "bg-accent",
  },
  PERSONAL: {
    label: "Cá nhân · Đã ẩn",
    dotClass: "bg-muted",
  },
  LOAN_DISBURSEMENT: {
    label: "Giải ngân vay",
    dotClass: "bg-accent",
  },
  OVERNIGHT_YIELD: {
    label: "Lãi qua đêm",
    dotClass: "bg-warn",
  },
};

export function SwipeTriagePanel({
  swipeQueue,
  recentLedger,
  onSwipe,
  isPending,
}: SwipeTriagePanelProps) {
  return (
    <section
      aria-label="Hàng Đợi Vuốt 15 Giây Cuối Ngày và Nhật Ký Sổ Cái"
      className="panel-surface space-y-5 rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs text-muted">
            Open Banking AIS · Tách bạch dòng tiền kinh doanh và sinh hoạt gia đình
          </p>
          <h2 className="text-base font-semibold text-balance text-ink">
            Hàng Đợi Phân Loại 15 Giây Cuối Ngày
          </h2>
        </div>
        <span className="tabular-nums inline-flex items-center rounded-full bg-soft px-2.5 py-1 font-mono text-xs font-medium text-ink-2">
          {swipeQueue.length} chờ duyệt
        </span>
      </div>

      {swipeQueue.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-soft/45 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-money/12 text-money">
              <CheckBadgeIcon />
            </span>
            <div>
              <p className="text-sm font-medium text-ink">
                Sổ cái hôm nay đã phân loại sạch 100%
              </p>
              <p className="text-xs text-muted">
                Chạy Khóa Sổ Đêm 23:59 ở thanh kịch bản bên phải để cộng lãi qua đêm và ký lại SHA-256.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {swipeQueue.map((item) => {
            const isInflow = item.direction === "INFLOW";
            return (
              <article
                className="rounded-xl border border-line bg-soft/35 p-4"
                key={item.id}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-card",
                        isInflow ? "text-money" : "text-ink-2",
                      )}
                    >
                      {isInflow ? <ArrowDownLeftIcon /> : <ArrowUpRightIcon />}
                    </span>
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-medium text-ink">
                          {item.counterpartyName}
                        </h3>
                        <span className="rounded bg-soft px-1.5 py-0.5 font-mono text-[11px] text-muted">
                          {isInflow ? "Tiền vào" : "Tiền ra"}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-muted">
                        {item.bankNarrative}
                      </p>
                    </div>
                  </div>

                  <p
                    className={cn(
                      "tabular-nums font-mono text-base font-semibold",
                      isInflow ? "text-money" : "text-ink",
                    )}
                  >
                    {formatSignedVnd(item.amountMinor, item.direction)}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-card px-3 py-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 font-mono font-medium text-accent">
                    <SparkleAiIcon className="size-3.5" />
                    AI {item.aiConfidencePercent}%
                  </span>
                  <span aria-hidden="true" className="text-line-strong">
                    ·
                  </span>
                  <span className="font-medium text-ink-2">
                    Đề xuất: {SUGGESTION_LABELS[item.aiSuggestedCategory]}
                  </span>
                  <span className="text-muted">({item.aiReason})</span>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <button
                    className={cn(
                      "tactile-control inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
                      item.aiSuggestedCategory === "PERSONAL"
                        ? "border-accent/35 bg-accent/10 text-accent"
                        : "border-line bg-card text-ink-2 hover:bg-soft hover:text-ink",
                    )}
                    disabled={isPending}
                    onClick={() => onSwipe(item.id, "PERSONAL")}
                    type="button"
                  >
                    <ShieldEyeOffIcon className="size-3.5" />
                    <span>Cá nhân (Ẩn đời tư)</span>
                  </button>

                  <button
                    className={cn(
                      "tactile-control inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
                      item.aiSuggestedCategory === "BUSINESS_EXPENSE"
                        ? "border-accent/35 bg-accent/10 text-accent"
                        : "border-line bg-card text-ink-2 hover:bg-soft hover:text-ink",
                    )}
                    disabled={isPending}
                    onClick={() => onSwipe(item.id, "BUSINESS_EXPENSE")}
                    type="button"
                  >
                    <BriefcaseCapitalIcon className="size-3.5" />
                    <span>Chi phí KD hợp lý</span>
                  </button>

                  <button
                    className={cn(
                      "tactile-control inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
                      item.aiSuggestedCategory === "BUSINESS_REVENUE"
                        ? "border-accent/35 bg-accent/10 text-accent"
                        : "border-line bg-card text-ink-2 hover:bg-soft hover:text-ink",
                    )}
                    disabled={isPending}
                    onClick={() => onSwipe(item.id, "BUSINESS_REVENUE")}
                    type="button"
                  >
                    <WalletCleanIcon className="size-3.5" />
                    <span>Doanh thu KD</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="border-t border-line pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-ink-2">
            Nhật Ký Sổ Cái Phụ Gần Đây
          </h3>
          <span className="font-mono text-[11px] text-muted">
            Append-Only Audit Trail
          </span>
        </div>

        <div className="ledger-scroll rounded-xl border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-soft/55 text-muted">
                <th className="px-3.5 py-2.5 font-medium" scope="col">
                  Hạng mục
                </th>
                <th className="px-3.5 py-2.5 font-medium" scope="col">
                  Bút toán &amp; chứng từ
                </th>
                <th
                  className="px-3.5 py-2.5 text-right font-medium"
                  scope="col"
                >
                  Số tiền (VND)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-card">
              {recentLedger.slice(0, 6).map((entry) => {
                const meta = LEDGER_CATEGORY_META[entry.category];
                return (
                  <tr
                    className="transition-colors hover:bg-soft/40"
                    key={entry.id}
                  >
                    <td className="whitespace-nowrap px-3.5 py-2.5">
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink-2">
                        <span
                          aria-hidden="true"
                          className={cn("size-1.5 rounded-full", meta.dotClass)}
                        />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <p className="font-medium text-ink">{entry.label}</p>
                      {entry.note && (
                        <p className="mt-0.5 text-[11px] text-muted">
                          {entry.note}
                        </p>
                      )}
                    </td>
                    <td
                      className={cn(
                        "tabular-nums whitespace-nowrap px-3.5 py-2.5 text-right font-mono text-xs font-semibold",
                        entry.direction === "INFLOW"
                          ? "text-money"
                          : "text-ink",
                      )}
                    >
                      {formatSignedVnd(entry.amountMinor, entry.direction)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
