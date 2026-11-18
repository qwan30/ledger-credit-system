import { formatVnd } from "@/lib/merchants/format";
import type {
  CloseDaySummary,
  VietQrNotification,
} from "@/lib/merchants/types";

interface TingTingBannerProps {
  notification: VietQrNotification | null;
  closeSummary: CloseDaySummary | null;
  onDismiss: () => void;
}

export function TingTingBanner({
  notification,
  closeSummary,
  onDismiss,
}: TingTingBannerProps) {
  if (!notification && !closeSummary) {
    return null;
  }

  if (notification) {
    const grossAmount =
      notification.amountMinor ??
      (
        BigInt(notification.netPocketMinor) +
        BigInt(notification.taxReservedMinor)
      ).toString();

    return (
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-950 px-5 py-3.5 text-emerald-50 shadow-sm"
        role="status"
      >
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-950">
            TING-TING! VIETQR
          </span>
          <p className="tabular-nums font-medium">
            +{formatVnd(grossAmount)} -&gt; Thực bỏ túi:{" "}
            <strong className="font-bold text-emerald-300">
              {formatVnd(notification.netPocketMinor)}
            </strong>{" "}
            | Đã cất Quỹ Thuế:{" "}
            <strong className="font-bold text-amber-300">
              {formatVnd(notification.taxReservedMinor)}
            </strong>{" "}
            |{" "}
            {notification.scoreDelta > 0
              ? `Điểm tín dụng tăng (+${notification.scoreDelta})`
              : notification.scoreDelta < 0
                ? `Điểm tín dụng điều chỉnh (${notification.scoreDelta})`
                : "Điểm tín dụng giữ ổn định (0)"}
          </p>
        </div>
        <button
          aria-label="Đóng thông báo Ting-ting"
          className="tactile-control min-h-9 rounded-lg border border-emerald-700 px-3 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-900"
          onClick={onDismiss}
          type="button"
        >
          Đóng
        </button>
      </div>
    );
  }

  if (!closeSummary) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-slate-900 px-5 py-3.5 text-slate-100 shadow-sm"
      role="status"
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="rounded-full bg-amber-400 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-950">
          KHÓA SỔ 23:59 HOÀN TẤT
        </span>
        <p className="tabular-nums">
          Lãi qua đêm cộng Quỹ Thuế:{" "}
          <strong className="font-bold text-amber-300">
            +{formatVnd(closeSummary.yieldEarnedMinor)}
          </strong>{" "}
          | Điểm Passport mới:{" "}
          <strong className="font-bold text-emerald-300">
            {closeSummary.newCreditScore}/850
          </strong>{" "}
          | SHA-256:{" "}
          <code className="font-mono text-xs text-slate-300">
            {closeSummary.newPassportHash.slice(0, 16)}…
          </code>
        </p>
      </div>
      <button
        aria-label="Đóng thông báo khóa sổ"
        className="tactile-control min-h-9 rounded-lg border border-slate-700 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800"
        onClick={onDismiss}
        type="button"
      >
        Đóng
      </button>
    </div>
  );
}
