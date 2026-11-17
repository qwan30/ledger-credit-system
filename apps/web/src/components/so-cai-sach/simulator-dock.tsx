import { cn } from "@/lib/utils";

export type SimulatorActionId =
  | "VIETQR_PHO_130K"
  | "VIETQR_PARTY_22M"
  | "BANK_BEEF_8M5"
  | "BANK_TUITION_4M2"
  | "CLOSE_DAY_2359"
  | "RESET_DEMO";

interface SimulatorDockProps {
  activeAction: SimulatorActionId | null;
  onRunAction: (action: SimulatorActionId) => void;
  errorMessage: string | null;
}

const SIMULATOR_ACTIONS: Array<{
  id: SimulatorActionId;
  label: string;
  sublabel: string;
  tone: "emerald" | "amber" | "slate" | "ghost";
}> = [
  {
    id: "VIETQR_PHO_130K",
    label: "🍜 Khách quét VietQR: 2 tô phở (+130.000 ₫)",
    sublabel: "Tự động tách 4.5% vào Quỹ Thuế & nổ thông báo Ting-ting!",
    tone: "emerald",
  },
  {
    id: "VIETQR_PARTY_22M",
    label: "🎉 Đơn tiệc công ty (+22.000.000 ₫ — Vượt mốc 1 tỷ!)",
    sublabel: "Chạm 1,007 tỷ VND • Kích hoạt máy so sánh thuế NĐ 141/2026",
    tone: "emerald",
  },
  {
    id: "BANK_BEEF_8M5",
    label: "🥩 Nhập thịt bò mối sáng (-8.500.000 ₫ vào hàng đợi Vuốt)",
    sublabel: "Đẩy giao dịch IBFT từ Open Banking AIS vào hàng đợi phân loại",
    tone: "slate",
  },
  {
    id: "BANK_TUITION_4M2",
    label: "🎒 Học phí cho con (-4.200.000 ₫ vào hàng đợi Vuốt)",
    sublabel: "AI nhận diện chi tiêu gia đình để bật Privacy Shield ẩn 100%",
    tone: "slate",
  },
  {
    id: "CLOSE_DAY_2359",
    label: "🌙 Khóa Sổ Đêm 23:59 (Cộng lãi qua đêm & Cập nhật Passport)",
    sublabel: "Cộng lãi 3.5%/năm và ký lại mã băm SHA-256 mới nhất",
    tone: "amber",
  },
  {
    id: "RESET_DEMO",
    label: "↺ Khôi phục kịch bản mẫu",
    sublabel: "Đưa doanh thu về 985.000.000 ₫ (98,5% mốc 1 tỷ) ban đầu",
    tone: "ghost",
  },
];

const TONE_CLASSES: Record<
  (typeof SIMULATOR_ACTIONS)[number]["tone"],
  string
> = {
  emerald:
    "border-emerald-700/20 bg-emerald-50/90 text-emerald-950 hover:border-emerald-600 hover:bg-emerald-100/80",
  amber:
    "border-amber-500/30 bg-amber-50 text-amber-950 hover:border-amber-500 hover:bg-amber-100/80",
  slate:
    "border-slate-200 bg-slate-50 text-slate-900 hover:border-slate-400 hover:bg-slate-100",
  ghost:
    "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
};

export function SimulatorDock({
  activeAction,
  onRunAction,
  errorMessage,
}: SimulatorDockProps) {
  const isBusy = activeAction !== null;

  return (
    <aside
      aria-label="Giả Lập Thực Chiến 60 Giây"
      className="rounded-3xl border border-slate-300 bg-white p-5 shadow-sm xl:sticky xl:top-6"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
        <div>
          <span className="font-mono text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
            LIVE SIMULATOR DOCK
          </span>
          <h2 className="text-base font-bold text-slate-950">
            Giả Lập Thực Chiến 60 Giây
          </h2>
        </div>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-900">
          1-Click
        </span>
      </div>

      <p className="mt-2.5 text-xs leading-5 text-slate-600">
        Bấm từng kịch bản bên dưới để kiểm chứng luồng tiền thực tế từ quầy phở
        đến Hộ Chiếu Tín Dụng ngân hàng.
      </p>

      {errorMessage && (
        <div
          className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      <div className="mt-4 space-y-2.5">
        {SIMULATOR_ACTIONS.map((item) => {
          const runningThis = activeAction === item.id;
          return (
            <button
              className={cn(
                "tactile-control flex min-h-12 w-full flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left disabled:opacity-60",
                TONE_CLASSES[item.tone],
              )}
              disabled={isBusy}
              key={item.id}
              onClick={() => onRunAction(item.id)}
              type="button"
            >
              <span className="text-xs font-bold leading-snug">
                {item.label}
              </span>
              <span className="mt-0.5 text-[11px] leading-4 opacity-80">
                {runningThis ? "Đang xử lý giao dịch..." : item.sublabel}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
