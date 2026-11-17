import { formatVnd } from "@/lib/merchants/format";
import type { MerchantPots } from "@/lib/merchants/types";

interface VirtualPotsGridProps {
  pots: MerchantPots;
  overnightYieldBps: number;
}

export function VirtualPotsGrid({
  pots,
  overnightYieldBps,
}: VirtualPotsGridProps) {
  const yieldPercent = (overnightYieldBps / 100).toFixed(1);

  return (
    <section aria-label="4 Ngăn Tiền Ảo Trên Tài Khoản Gốc" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold tracking-tight text-slate-900">
          4 Ngăn Tiền Ảo Thông Minh (Sub-Ledger)
        </h2>
        <span className="font-mono text-xs text-slate-500">
          Đơn vị: VND nguyên tuyệt đối
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <article className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800">
              Thực bỏ túi
            </span>
            <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-900">
              TIỀN SẠCH
            </span>
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-950">
            {formatVnd(pots.netPocketMinor)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Chi tiêu an tâm không lo thâm hụt tiền nộp thuế cuối kỳ
          </p>
        </article>

        <article className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-900">
              Quỹ Thuế an toàn (Sinh lời {yieldPercent}%/năm)
            </span>
            <span className="tabular-nums rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
              +{formatVnd(pots.accruedYieldMinor)} lãi
            </span>
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-950">
            {formatVnd(pots.taxReserveMinor)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Tự động trích lập từ mỗi giao dịch VietQR tại quầy
          </p>
        </article>

        <article className="rounded-2xl border border-sky-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-sky-900">
              Vốn xoay vòng
            </span>
            <span className="rounded-md bg-sky-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-900">
              NHẬP HÀNG &amp; VAY
            </span>
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-950">
            {formatVnd(pots.workingCapitalMinor)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Quỹ thanh toán nhà cung cấp &amp; nhận giải ngân tín chấp
          </p>
        </article>

        <article className="rounded-2xl border border-slate-300 bg-slate-50 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Cá nhân (Ẩn 100% khỏi Ngân hàng)
            </span>
            <span className="rounded-md bg-slate-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
              PRIVACY SHIELD
            </span>
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {formatVnd(pots.personalMinor)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Học phí, sinh hoạt gia đình được che hoàn toàn khi xét duyệt vay
          </p>
        </article>
      </div>
    </section>
  );
}
