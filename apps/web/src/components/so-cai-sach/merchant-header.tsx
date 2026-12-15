import Link from "next/link";

import {
  BankBuildingIcon,
  BrandLedgerIcon,
  MoonClockIcon,
  SunModeIcon,
} from "@/components/so-cai-sach/icons";
import type {
  EngineSource,
  MerchantProfile,
  MerchantSector,
} from "@/lib/merchants/types";
import { cn } from "@/lib/utils";

export type CockpitViewMode = "ALL" | "MERCHANT" | "LENDER";

const SECTOR_OPTIONS: Array<{
  value: MerchantSector;
  label: string;
  rate: string;
}> = [
  { value: "FNB_MANUFACTURING", label: "Ăn uống · SX", rate: "4.5%" },
  { value: "RETAIL_GOODS", label: "Bán lẻ", rate: "1.5%" },
  { value: "SERVICES", label: "Dịch vụ", rate: "7.0%" },
  { value: "PROPERTY_LEASING", label: "Cho thuê", rate: "10.0%" },
];

interface MerchantHeaderProps {
  merchant: MerchantProfile;
  source: EngineSource;
  viewMode: CockpitViewMode;
  onViewModeChange: (mode: CockpitViewMode) => void;
  onSectorChange: (sector: MerchantSector) => void;
  isPending: boolean;
  compactShell?: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export function MerchantHeader({
  merchant,
  source,
  viewMode,
  onViewModeChange,
  onSectorChange,
  isPending,
  compactShell = false,
  theme,
  onToggleTheme,
}: MerchantHeaderProps) {
  return (
    <header className="panel-surface overflow-clip rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-ink text-card">
              <BrandLedgerIcon className="size-4" />
            </span>
            <span className="text-sm font-semibold text-ink">Sổ Cái Sạch</span>
            <span className="hidden rounded-md bg-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted sm:inline">
              VN 2026
            </span>
          </div>

          <span aria-hidden="true" className="h-4 w-px bg-line" />

          <span className="inline-flex items-center gap-1.5 rounded-full bg-soft px-2.5 py-1 font-mono text-xs font-medium text-ink-2">
            <span
              aria-hidden="true"
              className={cn(
                "size-2 rounded-full",
                source === "live-api" ? "bg-live" : "bg-warn",
              )}
            />
            {source === "live-api" ? "API Live :3000" : "Local Sandbox Engine"}
          </span>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <div
            aria-label="Chế độ hiển thị"
            className="cockpit-tablist min-w-0 flex-1 rounded-lg bg-soft/70 px-1 sm:flex-none"
            role="tablist"
          >
            {(
              [
                { id: "ALL", label: "Toàn cảnh 3-in-1" },
                { id: "MERCHANT", label: "Quầy Chủ Quán" },
                { id: "LENDER", label: "Cổng Ngân Hàng" },
              ] as const
            ).map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  aria-selected={active}
                  className="cockpit-tab min-h-9 min-w-0 flex-1 truncate px-2 py-1.5 text-center text-xs font-medium sm:flex-none sm:px-3"
                  id={`cockpit-tab-${tab.id.toLowerCase()}`}
                  key={tab.id}
                  onClick={() => onViewModeChange(tab.id)}
                  role="tab"
                  title={tab.label}
                  type="button"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            aria-label={
              theme === "dark"
                ? "Chuyển sang giao diện sáng"
                : "Chuyển sang giao diện tối"
            }
            className="tactile-control inline-flex size-9 items-center justify-center rounded-lg border border-line bg-card text-ink-2 hover:bg-soft hover:text-ink"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}
            type="button"
          >
            {theme === "dark" ? <SunModeIcon /> : <MoonClockIcon />}
          </button>

          {!compactShell && (
            <Link
              href="/riverside"
              prefetch={false}
              className="tactile-control inline-flex min-h-9 w-full items-center justify-center rounded-lg border border-line bg-card px-2.5 text-xs font-medium text-ink-2 hover:bg-soft sm:w-auto"
            >
              Riverside 3D
            </Link>
          )}

          {!compactShell && (
            <div className="hidden items-center gap-1.5 md:flex">
              <Link
                className="tactile-control inline-flex min-h-9 items-center rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:bg-soft hover:text-ink"
                href="/login"
              >
                Đăng nhập BFF
              </Link>
              <Link
                className="tactile-control inline-flex min-h-9 items-center rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:bg-soft hover:text-ink"
                href="/dashboard"
              >
                Customer Shell
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 px-4 py-4 sm:px-5 lg:flex-row lg:items-center">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-balance text-ink sm:text-2xl">
              {merchant.businessName}
            </h1>
            <span className="rounded-md bg-soft px-2 py-0.5 font-mono text-xs text-ink-2">
              MST {merchant.taxCode}
            </span>
            <span className="rounded-md bg-soft px-2 py-0.5 font-mono text-xs text-muted">
              {merchant.qrCounterCode}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>
              Chủ hộ: <strong className="font-medium text-ink-2">{merchant.ownerName}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-ink-2">
              <BankBuildingIcon className="size-3.5 text-money" />
              <span className="font-medium">
                {merchant.linkedBankName} {merchant.linkedAccountMasked}
              </span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="text-pretty text-muted">
              Tiền nằm 100% tại tài khoản gốc của bạn · Kết nối Open API TT64/2024/TT-NHNN
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-1.5 lg:items-end">
          <span className="text-xs font-medium text-muted">
            Biểu thuế ngành Nghị định 141/2026
          </span>
          <div
            aria-label="Chọn ngành nghề kinh doanh"
            className="flex flex-wrap gap-1 rounded-xl bg-soft p-1 sm:flex-nowrap"
            role="group"
          >
            {SECTOR_OPTIONS.map((option) => {
              const selected = merchant.sector === option.value;
              return (
                <button
                  aria-pressed={selected}
                  className={cn(
                    "tactile-control inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium",
                    selected
                      ? "bg-card text-ink ring-1 ring-line-strong"
                      : "text-ink-2 hover:text-ink",
                  )}
                  disabled={isPending}
                  key={option.value}
                  onClick={() => onSectorChange(option.value)}
                  type="button"
                >
                  <span>{option.label}</span>
                  <span
                    className={cn(
                      "tabular-nums font-mono text-[11px]",
                      selected ? "text-accent" : "text-muted",
                    )}
                  >
                    {option.rate}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
