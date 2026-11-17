import Link from "next/link";

import type {
  EngineSource,
  MerchantProfile,
  MerchantSector,
} from "@/lib/merchants/types";
import { cn } from "@/lib/utils";

export type CockpitViewMode = "ALL" | "MERCHANT" | "LENDER";

const SECTOR_OPTIONS: Array<{ value: MerchantSector; label: string }> = [
  { value: "FNB_MANUFACTURING", label: "Ăn uống / SX 4.5%" },
  { value: "RETAIL_GOODS", label: "Bán lẻ / Tạp hóa 1.5%" },
  { value: "SERVICES", label: "Dịch vụ 7.0%" },
  { value: "PROPERTY_LEASING", label: "Cho thuê tài sản 10.0%" },
];

interface MerchantHeaderProps {
  merchant: MerchantProfile;
  source: EngineSource;
  viewMode: CockpitViewMode;
  onViewModeChange: (mode: CockpitViewMode) => void;
  onSectorChange: (sector: MerchantSector) => void;
  isPending: boolean;
  compactShell?: boolean;
}

export function MerchantHeader({
  merchant,
  source,
  viewMode,
  onViewModeChange,
  onSectorChange,
  isPending,
  compactShell = false,
}: MerchantHeaderProps) {
  return (
    <header className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-950 px-3 py-1 font-mono text-xs font-medium text-emerald-100">
            SỔ CÁI SẠCH • VN 2026
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs font-medium",
              source === "live-api"
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-amber-300 bg-amber-50 text-amber-900",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-2 w-2 rounded-full",
                source === "live-api" ? "bg-emerald-600" : "bg-amber-600",
              )}
            />
            {source === "live-api" ? "API Live :3000" : "Local Sandbox Engine"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            aria-label="Chế độ hiển thị"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
            role="tablist"
          >
            {(
              [
                { id: "ALL", label: "Toàn cảnh 3-in-1" },
                { id: "MERCHANT", label: "1. Quầy Chủ Quán" },
                { id: "LENDER", label: "2. Cổng Ngân Hàng" },
              ] as const
            ).map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  aria-selected={active}
                  className={cn(
                    "tactile-control min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold",
                    active
                      ? "bg-white text-slate-950 shadow-xs"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                  key={tab.id}
                  onClick={() => onViewModeChange(tab.id)}
                  role="tab"
                  type="button"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {!compactShell && (
            <div className="flex items-center gap-2">
              <Link
                className="tactile-control inline-flex min-h-9 items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                href="/login"
              >
                Đăng nhập BFF
              </Link>
              <Link
                className="tactile-control inline-flex min-h-9 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                href="/dashboard"
              >
                Customer Shell
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-3xl border border-emerald-900/15 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-900">
                MST: {merchant.taxCode}
              </span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700">
                {merchant.qrCounterCode}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-balance text-slate-950 sm:text-3xl">
              {merchant.businessName}
            </h1>
            <p className="text-sm text-slate-600">
              Chủ hộ kinh doanh:{" "}
              <strong className="font-semibold text-slate-900">
                {merchant.ownerName}
              </strong>
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950 lg:max-w-md">
            <div className="flex items-center gap-2 font-semibold">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600"
              />
              <span>
                {merchant.linkedBankName} • {merchant.linkedAccountMasked}
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-emerald-900/90">
              Tiền nằm 100% tại tài khoản gốc của bạn — kết nối Open API Thông
              tư 64/2024/TT-NHNN, không qua ví trung gian.
            </p>
          </div>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              Ngành nghề tính thuế Nghị định 141/2026:
            </span>
            <div
              aria-label="Chọn ngành nghề kinh doanh"
              className="flex flex-wrap gap-2"
              role="group"
            >
              {SECTOR_OPTIONS.map((option) => {
                const selected = merchant.sector === option.value;
                return (
                  <button
                    aria-pressed={selected}
                    className={cn(
                      "tactile-control min-h-10 rounded-xl border px-3.5 py-2 text-xs font-semibold",
                      selected
                        ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50",
                    )}
                    disabled={isPending}
                    key={option.value}
                    onClick={() => onSectorChange(option.value)}
                    type="button"
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
