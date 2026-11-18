import {
  CheckBadgeIcon,
  CloseSmallIcon,
  QrScanIcon,
} from "@/components/so-cai-sach/icons";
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

    const scoreCopy =
      notification.scoreDelta > 0
        ? `Điểm tín dụng tăng (+${notification.scoreDelta})`
        : notification.scoreDelta < 0
          ? `Điểm tín dụng điều chỉnh (${notification.scoreDelta})`
          : "Điểm tín dụng giữ ổn định (0)";

    return (
      <div
        aria-live="polite"
        className="panel-surface flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-2 border-l-money px-4 py-2.5"
        role="status"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-money/12 px-2 py-0.5 font-mono text-xs font-medium text-money">
            <QrScanIcon className="size-3.5" />
            VietQR +{formatVnd(grossAmount)}
          </span>

          <span className="tabular-nums text-ink-2">
            Thực bỏ túi:{" "}
            <strong className="font-mono font-semibold text-ink">
              {formatVnd(notification.netPocketMinor)}
            </strong>
          </span>

          <span aria-hidden="true" className="text-line-strong">
            ·
          </span>

          <span className="tabular-nums text-ink-2">
            Đã cất Quỹ Thuế:{" "}
            <strong className="font-mono font-semibold text-money">
              {formatVnd(notification.taxReservedMinor)}
            </strong>
          </span>

          <span aria-hidden="true" className="text-line-strong">
            ·
          </span>

          <span className="tabular-nums text-xs text-muted">{scoreCopy}</span>
        </div>

        <button
          aria-label="Đóng thông báo Ting-ting"
          className="tactile-control inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink"
          onClick={onDismiss}
          type="button"
        >
          <CloseSmallIcon />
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
      className="panel-surface flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-2 border-l-accent px-4 py-2.5"
      role="status"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-accent/12 px-2 py-0.5 font-mono text-xs font-medium text-accent">
          <CheckBadgeIcon className="size-3.5" />
          Khóa sổ 23:59
        </span>

        <span className="tabular-nums text-ink-2">
          Lãi qua đêm:{" "}
          <strong className="font-mono font-semibold text-money">
            +{formatVnd(closeSummary.yieldEarnedMinor)}
          </strong>
        </span>

        <span aria-hidden="true" className="text-line-strong">
          ·
        </span>

        <span className="tabular-nums text-ink-2">
          Điểm Passport:{" "}
          <strong className="font-mono font-semibold text-ink">
            {closeSummary.newCreditScore}/850
          </strong>
        </span>

        <span aria-hidden="true" className="text-line-strong">
          ·
        </span>

        <code className="font-mono text-xs text-muted">
          SHA-256 {closeSummary.newPassportHash.slice(0, 16)}…
        </code>
      </div>

      <button
        aria-label="Đóng thông báo khóa sổ"
        className="tactile-control inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink"
        onClick={onDismiss}
        type="button"
      >
        <CloseSmallIcon />
      </button>
    </div>
  );
}
