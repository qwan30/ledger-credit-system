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

const LEDGER_CATEGORY_BADGES: Record<
  LedgerCategory,
  { label: string; className: string }
> = {
  BUSINESS_REVENUE: {
    label: "Doanh thu KD",
    className: "bg-emerald-100 text-emerald-900",
  },
  BUSINESS_EXPENSE: {
    label: "Chi phí hợp lý",
    className: "bg-sky-100 text-sky-900",
  },
  PERSONAL: {
    label: "Cá nhân • Đã ẩn",
    className: "bg-slate-200 text-slate-800",
  },
  LOAN_DISBURSEMENT: {
    label: "Giải ngân vay",
    className: "bg-indigo-100 text-indigo-900",
  },
  OVERNIGHT_YIELD: {
    label: "Lãi qua đêm",
    className: "bg-amber-100 text-amber-950",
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
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Open Banking AIS • Tách dòng tiền đời tư &amp; kinh doanh
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">
            Hàng Đợi &ldquo;Vuốt 15 Giây Cuối Ngày&rdquo;
          </h2>
        </div>
        <span className="rounded-full bg-slate-900 px-3 py-1 font-mono text-xs font-semibold text-white">
          {swipeQueue.length} chờ duyệt
        </span>
      </div>

      {swipeQueue.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
          <p className="text-sm font-semibold text-emerald-950">
            Sổ cái hôm nay đã sạch 100%! Mọi giao dịch ngân hàng đã được phân
            loại minh bạch.
          </p>
          <p className="mt-1 text-xs text-emerald-800">
            Bạn có thể bấm &ldquo;🌙 Khóa Sổ Đêm 23:59&rdquo; để cộng lãi qua đêm và cập
            nhật Hộ Chiếu Tín Dụng.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {swipeQueue.map((item) => {
            const isInflow = item.direction === "INFLOW";
            return (
              <article
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                key={item.id}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 font-mono text-[11px] font-bold",
                          isInflow
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-rose-100 text-rose-900",
                        )}
                      >
                        {isInflow ? "TIỀN VÀO" : "TIỀN RA"}
                      </span>
                      <h3 className="text-sm font-bold text-slate-950">
                        {item.counterpartyName}
                      </h3>
                    </div>
                    <p className="font-mono text-xs text-slate-600">
                      Nội dung CK: {item.bankNarrative}
                    </p>
                  </div>

                  <p
                    className={cn(
                      "tabular-nums text-lg font-bold",
                      isInflow ? "text-emerald-700" : "text-slate-950",
                    )}
                  >
                    {formatSignedVnd(item.amountMinor, item.direction)}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200/80 bg-white px-3 py-2 text-xs text-slate-700">
                  <span className="rounded-md bg-emerald-700 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                    AI {item.aiConfidencePercent}%
                  </span>
                  <span className="font-semibold text-slate-900">
                    Gợi ý: {SUGGESTION_LABELS[item.aiSuggestedCategory]}
                  </span>
                  <span className="text-slate-500">• {item.aiReason}</span>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <button
                    className={cn(
                      "tactile-control min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold",
                      item.aiSuggestedCategory === "PERSONAL"
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100",
                    )}
                    disabled={isPending}
                    onClick={() => onSwipe(item.id, "PERSONAL")}
                    type="button"
                  >
                    ⬅ Cá nhân (Ẩn đời tư)
                  </button>

                  <button
                    className={cn(
                      "tactile-control min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold",
                      item.aiSuggestedCategory === "BUSINESS_EXPENSE"
                        ? "border-sky-700 bg-sky-700 text-white"
                        : "border-sky-300 bg-white text-sky-900 hover:bg-sky-50",
                    )}
                    disabled={isPending}
                    onClick={() => onSwipe(item.id, "BUSINESS_EXPENSE")}
                    type="button"
                  >
                    ➡ Chi phí KD hợp lý
                  </button>

                  <button
                    className={cn(
                      "tactile-control min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold",
                      item.aiSuggestedCategory === "BUSINESS_REVENUE"
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : "border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50",
                    )}
                    disabled={isPending}
                    onClick={() => onSwipe(item.id, "BUSINESS_REVENUE")}
                    type="button"
                  >
                    ⬆ Doanh thu KD
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="border-t border-slate-100 pt-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Dòng Chảy Sổ Cái Phụ Gần Đây
          </h3>
          <span className="font-mono text-xs text-slate-500">
            Append-Only Audit Trail
          </span>
        </div>

        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/50">
          {recentLedger.slice(0, 6).map((entry) => {
            const badge = LEDGER_CATEGORY_BADGES[entry.category];
            return (
              <li
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                key={entry.id}
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold",
                        badge.className,
                      )}
                    >
                      {badge.label}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {entry.label}
                    </span>
                  </div>
                  {entry.note && (
                    <p className="text-slate-500">{entry.note}</p>
                  )}
                </div>

                <span
                  className={cn(
                    "tabular-nums font-mono text-sm font-bold",
                    entry.direction === "INFLOW"
                      ? "text-emerald-700"
                      : "text-slate-800",
                  )}
                >
                  {formatSignedVnd(entry.amountMinor, entry.direction)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
