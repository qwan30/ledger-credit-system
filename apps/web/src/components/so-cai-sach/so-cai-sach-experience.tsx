"use client";

import { useState } from "react";

import { BankUnderwritingPortal } from "@/components/so-cai-sach/bank-underwriting-portal";
import {
  MerchantHeader,
  type CockpitViewMode,
} from "@/components/so-cai-sach/merchant-header";
import {
  SimulatorDock,
  type SimulatorActionId,
} from "@/components/so-cai-sach/simulator-dock";
import { SwipeTriagePanel } from "@/components/so-cai-sach/swipe-triage-panel";
import { TaxRadarCard } from "@/components/so-cai-sach/tax-radar-card";
import { TingTingBanner } from "@/components/so-cai-sach/ting-ting-banner";
import { VirtualPotsGrid } from "@/components/so-cai-sach/virtual-pots-grid";
import type {
  CloseDaySummary,
  EngineSource,
  MerchantDemoState,
  MerchantMutationEnvelope,
  MerchantSector,
  SwipeClassification,
  VietQrNotification,
} from "@/lib/merchants/types";

interface SoCaiSachExperienceProps {
  initialState: MerchantDemoState;
  initialSource: EngineSource;
  compactShell?: boolean;
}

export function SoCaiSachExperience({
  initialState,
  initialSource,
  compactShell = false,
}: SoCaiSachExperienceProps) {
  const [demoState, setDemoState] = useState<MerchantDemoState>(initialState);
  const [source, setSource] = useState<EngineSource>(initialSource);
  const [viewMode, setViewMode] = useState<CockpitViewMode>("ALL");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [notification, setNotification] = useState<VietQrNotification | null>(
    null,
  );
  const [closeSummary, setCloseSummary] = useState<CloseDaySummary | null>(
    null,
  );
  const [activeSimulatorAction, setActiveSimulatorAction] =
    useState<SimulatorActionId | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleToggleTheme() {
    const nextTheme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = nextTheme;
    }
  }

  async function callMerchantBff(
    path: string,
    body?: Record<string, unknown>,
  ): Promise<MerchantMutationEnvelope> {
    const response = await fetch(`/api/merchants/${path}`, {
      method: "POST",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });

    const json = (await response.json()) as MerchantMutationEnvelope & {
      error?: { message?: string };
    };

    if (!response.ok || !json.data) {
      throw new Error(json.error?.message ?? "Không thể thực hiện thao tác");
    }

    setDemoState(json.data);
    if (json.source === "live-api" || json.source === "fallback") {
      setSource(json.source);
    }
    return json;
  }

  async function handleSimulatorAction(action: SimulatorActionId) {
    setErrorMessage(null);
    setActiveSimulatorAction(action);
    setIsMutating(true);

    try {
      if (action === "VIETQR_PHO_130K") {
        const res = await callMerchantBff("simulate/vietqr", {
          amountMinor: "130000",
          itemLabel: "2 tô phở tái nạm",
          note: "Khách quét VietQR tại quầy",
        });
        setCloseSummary(null);
        if (res.notification) {
          setNotification({
            ...res.notification,
            amountMinor: res.notification.amountMinor ?? "130000",
          });
        }
      } else if (action === "VIETQR_PARTY_22M") {
        const res = await callMerchantBff("simulate/vietqr", {
          amountMinor: "22000000",
          itemLabel: "Đơn tiệc công ty 250 suất",
          note: "Thanh toán VietQR hợp đồng đặt tiệc",
        });
        setCloseSummary(null);
        if (res.notification) {
          setNotification({
            ...res.notification,
            amountMinor: res.notification.amountMinor ?? "22000000",
          });
        }
      } else if (action === "BANK_BEEF_8M5") {
        await callMerchantBff("simulate/bank-tx", {
          direction: "OUTFLOW",
          amountMinor: "8500000",
          counterpartyName: "Lò mổ bò sạch Ba Vì",
          bankNarrative: "VCB IBFT thanh toan thit bo moi sang",
          aiSuggestedCategory: "BUSINESS_EXPENSE",
        });
      } else if (action === "BANK_TUITION_4M2") {
        await callMerchantBff("simulate/bank-tx", {
          direction: "OUTFLOW",
          amountMinor: "4200000",
          counterpartyName: "Trường Tiểu học Quốc tế",
          bankNarrative: "Chuyen khoan hoc phi hoc ky 2 cho be",
          aiSuggestedCategory: "PERSONAL",
        });
      } else if (action === "CLOSE_DAY_2359") {
        const res = await callMerchantBff("close-day");
        setNotification(null);
        if (res.closeSummary) {
          setCloseSummary(res.closeSummary);
        }
      } else if (action === "RESET_DEMO") {
        await callMerchantBff("reset-demo");
        setNotification(null);
        setCloseSummary(null);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Đã xảy ra lỗi kết nối",
      );
    } finally {
      setActiveSimulatorAction(null);
      setIsMutating(false);
    }
  }

  async function handleSectorChange(sector: MerchantSector) {
    setErrorMessage(null);
    setIsMutating(true);
    try {
      await callMerchantBff("sector", { sector });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Không thể đổi ngành nghề",
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleSwipe(
    itemId: string,
    classification: SwipeClassification,
  ) {
    setErrorMessage(null);
    setIsMutating(true);
    try {
      await callMerchantBff(`swipe-triage/${encodeURIComponent(itemId)}`, {
        classification,
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Không thể phân loại giao dịch",
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleAcceptOffer(offerId: string) {
    setErrorMessage(null);
    setIsMutating(true);
    try {
      await callMerchantBff(
        `loan-offers/${encodeURIComponent(offerId)}/accept`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Không thể nhận gói vay",
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleCreateOffer(draft: {
    lenderName: string;
    productName: string;
    maxAmountMinor: string;
    annualInterestRatePercent: number;
    tenorMonths: number;
    reviewerNote?: string;
  }) {
    setErrorMessage(null);
    setIsMutating(true);
    try {
      await callMerchantBff("loan-offers", draft);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Không thể tạo gói vay mới",
      );
    } finally {
      setIsMutating(false);
    }
  }

  const showMerchantCockpit = viewMode === "ALL" || viewMode === "MERCHANT";
  const showLenderPortal = viewMode === "ALL" || viewMode === "LENDER";

  return (
    <div className="space-y-4">
      <MerchantHeader
        compactShell={compactShell}
        isPending={isMutating}
        merchant={demoState.merchant}
        onSectorChange={handleSectorChange}
        onToggleTheme={handleToggleTheme}
        onViewModeChange={setViewMode}
        source={source}
        theme={theme}
        viewMode={viewMode}
      />

      <TingTingBanner
        closeSummary={closeSummary}
        notification={notification}
        onDismiss={() => {
          setNotification(null);
          setCloseSummary(null);
        }}
      />

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div
          aria-labelledby={`cockpit-tab-${viewMode.toLowerCase()}`}
          className="min-w-0 flex-1 space-y-5"
          role="tabpanel"
        >
          {showMerchantCockpit && (
            <div className="space-y-5">
              <VirtualPotsGrid
                overnightYieldBps={demoState.merchant.overnightYieldBps}
                pots={demoState.pots}
              />
              <TaxRadarCard tax={demoState.tax} />
              <SwipeTriagePanel
                isPending={isMutating}
                onSwipe={handleSwipe}
                recentLedger={demoState.recentLedger}
                swipeQueue={demoState.swipeQueue}
              />
            </div>
          )}

          {showLenderPortal && (
            <BankUnderwritingPortal
              creditPassport={demoState.creditPassport}
              isPending={isMutating}
              loanOffers={demoState.loanOffers}
              onAcceptOffer={handleAcceptOffer}
              onCreateOffer={handleCreateOffer}
            />
          )}
        </div>

        <div className="w-full xl:w-[348px] xl:shrink-0">
          <SimulatorDock
            activeAction={activeSimulatorAction}
            errorMessage={errorMessage}
            onRunAction={handleSimulatorAction}
          />
        </div>
      </div>
    </div>
  );
}
