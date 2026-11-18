import {
  BriefcaseCapitalIcon,
  ShieldEyeOffIcon,
  VaultTaxIcon,
  WalletCleanIcon,
} from "@/components/so-cai-sach/icons";
import { formatVnd, parseMinorBigInt } from "@/lib/merchants/format";
import type { MerchantPots } from "@/lib/merchants/types";

interface VirtualPotsGridProps {
  pots: MerchantPots;
  overnightYieldBps: number;
}

function computeSharePercent(part: bigint, total: bigint): number {
  if (total <= BigInt(0) || part <= BigInt(0)) {
    return 0;
  }
  return Number((part * BigInt(1000)) / total) / 10;
}

export function VirtualPotsGrid({
  pots,
  overnightYieldBps,
}: VirtualPotsGridProps) {
  const yieldPercent = (overnightYieldBps / 100).toFixed(1);

  const netBig = parseMinorBigInt(pots.netPocketMinor);
  const taxBig = parseMinorBigInt(pots.taxReserveMinor);
  const workBig = parseMinorBigInt(pots.workingCapitalMinor);
  const personalBig = parseMinorBigInt(pots.personalMinor);
  const totalBig = netBig + taxBig + workBig + personalBig;

  const netShare = computeSharePercent(netBig, totalBig);
  const taxShare = computeSharePercent(taxBig, totalBig);
  const workShare = computeSharePercent(workBig, totalBig);
  const personalShare = Math.max(0, 100 - netShare - taxShare - workShare);

  return (
    <section
      aria-label="4 Ngăn Tiền Ảo Trên Tài Khoản Gốc"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-sm font-semibold text-ink">
            4 Ngăn Tiền Ảo Thông Minh
          </h2>
          <span className="tabular-nums font-mono text-xs text-muted">
            Tổng số dư tài khoản gốc: {formatVnd(totalBig)}
          </span>
        </div>
        <span className="font-mono text-xs text-muted">
          Đơn vị: VND nguyên
        </span>
      </div>

      <div
        aria-hidden="true"
        className="flex h-1.5 w-full overflow-clip rounded-full bg-soft"
      >
        <div className="bg-money" style={{ width: `${netShare}%` }} />
        <div className="bg-accent" style={{ width: `${taxShare}%` }} />
        <div className="bg-ink-2/60" style={{ width: `${workShare}%` }} />
        <div className="bg-muted/35" style={{ width: `${personalShare}%` }} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="panel-surface flex flex-col justify-between rounded-2xl p-4">
          <div className="flex min-h-9 items-start justify-between gap-2">
            <span className="text-xs font-medium text-muted">Thực bỏ túi</span>
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-money/10 text-money">
              <WalletCleanIcon />
            </span>
          </div>
          <p className="tabular-nums mt-3 font-mono text-xl font-semibold text-ink xl:text-[22px]">
            {formatVnd(pots.netPocketMinor)}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs">
            <span className="text-muted">Khả dụng sau thuế</span>
            <span className="tabular-nums font-mono text-ink-2">
              {netShare.toFixed(0)}%
            </span>
          </div>
        </article>

        <article className="panel-surface flex flex-col justify-between rounded-2xl p-4">
          <div className="flex min-h-9 items-start justify-between gap-2">
            <span className="text-xs font-medium text-muted">
              Quỹ Thuế an toàn (Sinh lời {yieldPercent}%/năm)
            </span>
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
              <VaultTaxIcon />
            </span>
          </div>
          <p className="tabular-nums mt-3 font-mono text-xl font-semibold text-ink xl:text-[22px]">
            {formatVnd(pots.taxReserveMinor)}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs">
            <span className="text-muted">Lãi tích lũy</span>
            <span className="tabular-nums font-mono font-medium text-money">
              +{formatVnd(pots.accruedYieldMinor)}
            </span>
          </div>
        </article>

        <article className="panel-surface flex flex-col justify-between rounded-2xl p-4">
          <div className="flex min-h-9 items-start justify-between gap-2">
            <span className="text-xs font-medium text-muted">
              Vốn xoay vòng
            </span>
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-soft text-ink-2">
              <BriefcaseCapitalIcon />
            </span>
          </div>
          <p className="tabular-nums mt-3 font-mono text-xl font-semibold text-ink xl:text-[22px]">
            {formatVnd(pots.workingCapitalMinor)}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs">
            <span className="text-muted">Nhập hàng · Giải ngân</span>
            <span className="tabular-nums font-mono text-ink-2">
              {workShare.toFixed(0)}%
            </span>
          </div>
        </article>

        <article className="panel-surface flex flex-col justify-between rounded-2xl bg-soft/35 p-4">
          <div className="flex min-h-9 items-start justify-between gap-2">
            <span className="text-xs font-medium text-muted">
              Cá nhân (Ẩn 100% khỏi Ngân hàng)
            </span>
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-soft text-muted">
              <ShieldEyeOffIcon />
            </span>
          </div>
          <p className="tabular-nums mt-3 font-mono text-xl font-semibold text-ink-2 xl:text-[22px]">
            {formatVnd(pots.personalMinor)}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs">
            <span className="text-muted">Privacy Shield</span>
            <span className="font-mono text-[11px] text-muted">Đã che</span>
          </div>
        </article>
      </div>
    </section>
  );
}
