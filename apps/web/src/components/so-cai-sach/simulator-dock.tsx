import type { ReactNode } from "react";

import {
  BriefcaseCapitalIcon,
  InvoiceContractIcon,
  MoonClockIcon,
  QrScanIcon,
  RotateResetIcon,
  ShieldEyeOffIcon,
} from "@/components/so-cai-sach/icons";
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
  badge: string;
  sublabel: string;
  icon: ReactNode;
  badgeTone: "money" | "accent" | "neutral";
}> = [
  {
    id: "VIETQR_PHO_130K",
    label: "Khách quét VietQR: 2 tô phở",
    badge: "+130.000 ₫",
    sublabel: "Tự động tách 4.5% vào Quỹ Thuế & phát thông báo",
    icon: <QrScanIcon />,
    badgeTone: "money",
  },
  {
    id: "VIETQR_PARTY_22M",
    label: "Đơn tiệc công ty (Vượt mốc 1 tỷ)",
    badge: "+22.000.000 ₫",
    sublabel: "Chạm 1,007 tỷ VND · Kích hoạt máy so sánh NĐ 141",
    icon: <InvoiceContractIcon />,
    badgeTone: "accent",
  },
  {
    id: "BANK_BEEF_8M5",
    label: "Nhập thịt bò mối sáng",
    badge: "-8.500.000 ₫",
    sublabel: "Đẩy giao dịch IBFT vào hàng đợi phân loại 15 giây",
    icon: <BriefcaseCapitalIcon />,
    badgeTone: "neutral",
  },
  {
    id: "BANK_TUITION_4M2",
    label: "Học phí cho con",
    badge: "-4.200.000 ₫",
    sublabel: "AI gợi ý bật Privacy Shield ẩn khỏi hồ sơ vay",
    icon: <ShieldEyeOffIcon />,
    badgeTone: "neutral",
  },
  {
    id: "CLOSE_DAY_2359",
    label: "Khóa Sổ Đêm 23:59",
    badge: "+3.5%/năm",
    sublabel: "Cộng lãi qua đêm Quỹ Thuế & ký lại mã băm SHA-256",
    icon: <MoonClockIcon />,
    badgeTone: "money",
  },
  {
    id: "RESET_DEMO",
    label: "Khôi phục kịch bản mẫu",
    badge: "Reset",
    sublabel: "Đưa doanh thu về 985.000.000 ₫ (98,5% mốc 1 tỷ)",
    icon: <RotateResetIcon />,
    badgeTone: "neutral",
  },
];

const BADGE_CLASSES: Record<
  (typeof SIMULATOR_ACTIONS)[number]["badgeTone"],
  string
> = {
  money: "bg-money/10 text-money",
  accent: "bg-accent/10 text-accent",
  neutral: "bg-soft text-ink-2",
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
      className="panel-surface rounded-2xl p-4 xl:sticky xl:top-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <p className="text-[11px] font-medium text-muted">
            Bộ kích hoạt kịch bản trực tiếp
          </p>
          <h2 className="text-sm font-semibold text-ink">
            Giả Lập Thực Chiến 60 Giây
          </h2>
        </div>
        <span className="rounded-md bg-soft px-2 py-0.5 font-mono text-[11px] font-medium text-ink-2">
          1-Click
        </span>
      </div>

      <p className="mt-2.5 text-xs text-pretty text-muted">
        Chọn từng sự kiện bên dưới để kiểm chứng luồng tiền thực tế từ quầy bán
        hàng đến Hộ Chiếu Tín Dụng ngân hàng.
      </p>

      {errorMessage && (
        <div
          className="mt-3 rounded-lg border border-down/30 bg-down/10 px-3 py-2 text-xs font-medium text-down"
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      <div className="mt-3.5 space-y-2">
        {SIMULATOR_ACTIONS.map((item) => {
          const runningThis = activeAction === item.id;
          return (
            <button
              className={cn(
                "tactile-control group flex min-h-12 w-full items-start gap-2.5 rounded-xl border border-line bg-card p-2.5 text-left hover:border-line-strong hover:bg-soft/55 disabled:opacity-55",
                runningThis && "border-accent/40 bg-accent/[.05]",
              )}
              disabled={isBusy}
              key={item.id}
              onClick={() => onRunAction(item.id)}
              type="button"
            >
              <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-soft text-ink-2 group-hover:bg-card group-hover:text-ink">
                {item.icon}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-1.5">
                  <span className="text-xs font-medium leading-snug text-ink">
                    {item.label}
                  </span>
                  <span
                    className={cn(
                      "tabular-nums shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-medium",
                      BADGE_CLASSES[item.badgeTone],
                    )}
                  >
                    {item.badge}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-pretty text-muted">
                  {runningThis ? "Đang đồng bộ sổ cái..." : item.sublabel}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
