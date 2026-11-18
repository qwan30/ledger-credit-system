import { useState, type FormEvent } from "react";

import {
  BankBuildingIcon,
  CheckBadgeIcon,
  CopyHashIcon,
  ShieldEyeOffIcon,
} from "@/components/so-cai-sach/icons";
import { formatVnd } from "@/lib/merchants/format";
import type {
  CreditPassportState,
  LoanOfferItem,
} from "@/lib/merchants/types";
import { cn } from "@/lib/utils";

interface NewOfferDraft {
  lenderName: string;
  productName: string;
  maxAmountMinor: string;
  annualInterestRatePercent: number;
  tenorMonths: number;
  reviewerNote?: string;
}

interface BankUnderwritingPortalProps {
  creditPassport: CreditPassportState;
  loanOffers: LoanOfferItem[];
  onAcceptOffer: (offerId: string) => void;
  onCreateOffer: (draft: NewOfferDraft) => Promise<void>;
  isPending: boolean;
}

const TIER_LABELS: Record<CreditPassportState["tier"], string> = {
  A_PRIME: "Hạng A · PRIME",
  B_GROWTH: "Hạng B · GROWTH",
  C_BUILDING: "Hạng C · BUILDING",
};

function getBankMonogram(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 0 || !words[0]) {
    return "BK";
  }
  const first = words[0].replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (first.length >= 2) {
    return first.slice(0, 3);
  }
  return name.slice(0, 2).toUpperCase();
}

export function BankUnderwritingPortal({
  creditPassport,
  loanOffers,
  onAcceptOffer,
  onCreateOffer,
  isPending,
}: BankUnderwritingPortalProps) {
  const [lenderName, setLenderName] = useState("ACB SME Digital");
  const [productName, setProductName] = useState("Thấu chi Hộ Kinh Doanh Xanh");
  const [maxAmountMinor, setMaxAmountMinor] = useState("180000000");
  const [annualInterestRatePercent, setAnnualInterestRatePercent] =
    useState("8.5");
  const [tenorMonths, setTenorMonths] = useState("12");
  const [reviewerNote, setReviewerNote] = useState(
    "Ưu đãi đặc quyền cho Hộ Chiếu Tín Dụng SHA-256 hợp lệ",
  );
  const [copiedHash, setCopiedHash] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanDigits = maxAmountMinor.replace(/[^\d]/g, "");
    if (!cleanDigits) {
      return;
    }
    await onCreateOffer({
      lenderName: lenderName.trim(),
      productName: productName.trim(),
      maxAmountMinor: cleanDigits,
      annualInterestRatePercent:
        Number.parseFloat(annualInterestRatePercent) || 8.5,
      tenorMonths: Number.parseInt(tenorMonths, 10) || 12,
      reviewerNote: reviewerNote.trim() || undefined,
    });
  }

  async function handleCopyHash() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(creditPassport.sha256ProofHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    }
  }

  return (
    <section
      aria-label="Cổng Ngân Hàng Đấu Giá Vốn và Hộ Chiếu Tín Dụng"
      className="space-y-4"
    >
      <div className="rounded-2xl border border-passport-line bg-passport-bg p-5 text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-passport-line pb-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-md bg-white/10 text-emerald-300">
              <BankBuildingIcon className="size-3.5" />
            </span>
            <span className="font-mono text-xs text-slate-300">
              {creditPassport.sandboxBadge}
            </span>
          </div>
          <span className="rounded-md border border-white/12 bg-white/6 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-200">
            {TIER_LABELS[creditPassport.tier]}
          </span>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-12">
          <div className="flex flex-col justify-between space-y-3 lg:col-span-5">
            <div>
              <p className="text-xs text-slate-400">
                Hộ Chiếu Tín Dụng Số (Credit Passport)
              </p>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="tabular-nums font-mono text-4xl font-semibold text-white sm:text-5xl">
                  {creditPassport.creditScore}
                </span>
                <span className="font-mono text-xs text-slate-400">/ 850</span>
              </div>
            </div>

            <div className="rounded-xl border border-passport-line bg-passport-card px-3.5 py-2.5">
              <p className="text-xs text-slate-400">
                Hạn mức tín chấp đề xuất (Không tài sản đảm bảo)
              </p>
              <p className="tabular-nums mt-0.5 font-mono text-xl font-semibold text-emerald-400">
                {formatVnd(creditPassport.eligibleUnsecuredLimitMinor)}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="flex flex-col justify-between rounded-xl border border-passport-line bg-passport-card p-3.5">
              <div>
                <p className="text-xs text-slate-400">Dòng tiền VietQR sạch</p>
                <p className="tabular-nums mt-1.5 font-mono text-xl font-semibold text-white">
                  {creditPassport.cleanQrRatioPercent}%
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Xác thực qua Open API TT64
                </p>
              </div>
              <div className="mt-3 h-1 w-full overflow-clip rounded-full bg-white/10">
                <div
                  className="h-full w-full origin-left rounded-full bg-emerald-400"
                  style={{
                    transform: `scaleX(${Math.min(1, creditPassport.cleanQrRatioPercent / 100)})`,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-passport-line bg-passport-card p-3.5">
              <div>
                <p className="text-xs text-slate-400">Điểm tuân thủ thuế</p>
                <p className="tabular-nums mt-1.5 font-mono text-xl font-semibold text-white">
                  {creditPassport.taxComplianceScore}/100
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Chuẩn Nghị định 141/2026
                </p>
              </div>
              <div className="mt-3 h-1 w-full overflow-clip rounded-full bg-white/10">
                <div
                  className="h-full w-full origin-left rounded-full bg-indigo-400"
                  style={{
                    transform: `scaleX(${Math.min(1, creditPassport.taxComplianceScore / 100)})`,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-passport-line bg-passport-card p-3.5">
              <div>
                <p className="text-xs text-slate-400">Độ ổn định dòng tiền</p>
                <p className="tabular-nums mt-1.5 font-mono text-xl font-semibold text-white">
                  {creditPassport.cashflowConsistencyScore}/100
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Đối soát khóa sổ hàng đêm
                </p>
              </div>
              <div className="mt-3 h-1 w-full overflow-clip rounded-full bg-white/10">
                <div
                  className="h-full w-full origin-left rounded-full bg-emerald-400"
                  style={{
                    transform: `scaleX(${Math.min(1, creditPassport.cashflowConsistencyScore / 100)})`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-12">
          <div className="flex items-start gap-2.5 rounded-xl border border-passport-line bg-passport-card px-3.5 py-2.5 lg:col-span-6">
            <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-300">
              <ShieldEyeOffIcon className="size-3.5" />
            </span>
            <div className="space-y-0.5 text-xs">
              <p className="font-medium text-slate-100">
                Privacy Shield: Đã ẩn {creditPassport.personalDataHiddenCount}{" "}
                giao dịch chi tiêu cá nhân của chủ hộ
              </p>
              <p className="text-slate-400">
                Ngân hàng chỉ thẩm định dòng tiền kinh doanh ròng và chữ ký
                SHA-256.
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-passport-line bg-passport-card px-3.5 py-2.5 lg:col-span-6">
            <div className="min-w-0 flex-1 overflow-hidden">
              <span className="block font-mono text-[10px] text-slate-400">
                SHA-256 Cryptographic Business Proof
              </span>
              <code className="block truncate font-mono text-xs text-slate-200">
                {creditPassport.sha256ProofHash}
              </code>
            </div>
            <button
              className="tactile-control inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-white/6 px-2.5 py-1 font-mono text-xs text-slate-200 hover:bg-white/12"
              onClick={handleCopyHash}
              type="button"
            >
              {copiedHash ? (
                <>
                  <CheckBadgeIcon className="size-3.5 text-emerald-300" />
                  <span>Đã chép SHA-256</span>
                </>
              ) : (
                <>
                  <CopyHashIcon className="size-3.5" />
                  <span>Sao chép mã băm</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="panel-surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-xs text-muted">
              Cổng Thẩm Định Viên (ANALYST) · Đấu thầu lãi suất tín chấp minh bạch
            </p>
            <h2 className="text-base font-semibold text-balance text-ink">
              Sàn Đấu Giá Hạn Mức Đa Ngân Hàng
            </h2>
          </div>
          <span className="tabular-nums rounded-full bg-soft px-2.5 py-1 font-mono text-xs font-medium text-ink-2">
            {loanOffers.length} gói vay trực tuyến
          </span>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {loanOffers.map((offer, index) => {
            const accepted = offer.status === "ACCEPTED";
            const isLeadOffer = index === 0 && !accepted;

            return (
              <article
                className={cn(
                  "flex flex-col justify-between rounded-xl border p-4",
                  accepted
                    ? "border-money/35 bg-money/[.05]"
                    : "border-line bg-card",
                )}
                key={offer.id}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex size-7 items-center justify-center rounded-lg bg-soft font-mono text-[11px] font-semibold text-ink-2">
                        {getBankMonogram(offer.lenderName)}
                      </span>
                      <span className="text-sm font-semibold text-ink">
                        {offer.lenderName}
                      </span>
                    </div>
                    <span className="tabular-nums rounded-md bg-soft px-2 py-0.5 font-mono text-xs font-medium text-ink">
                      {offer.annualInterestRatePercent}%/năm
                    </span>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-ink-2">
                      {offer.productName}
                    </p>
                    <p className="tabular-nums mt-1 font-mono text-xl font-semibold text-ink">
                      {formatVnd(offer.maxAmountMinor)}
                    </p>
                  </div>

                  <p className="tabular-nums font-mono text-xs text-muted">
                    Kỳ hạn {offer.tenorMonths} tháng · Tín chấp 100%
                  </p>

                  {offer.reviewerNote && (
                    <p className="text-xs text-pretty text-muted">
                      {offer.reviewerNote}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-2">
                  {accepted ? (
                    <span className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-money/12 px-3 py-1.5 text-xs font-medium text-money">
                      <CheckBadgeIcon className="size-3.5" />
                      <span>Đã giải ngân vào Vốn xoay vòng</span>
                    </span>
                  ) : (
                    <button
                      className={cn(
                        "tactile-control min-h-9 w-full rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50",
                        isLeadOffer
                          ? "bg-accent text-on-accent hover:opacity-90"
                          : "border border-line-strong bg-soft/70 text-ink hover:bg-soft",
                      )}
                      disabled={isPending}
                      onClick={() => onAcceptOffer(offer.id)}
                      type="button"
                    >
                      Nhận Gói Vay Tín Chấp
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <form
          className="mt-5 space-y-4 rounded-xl border border-line bg-soft/40 p-4"
          onSubmit={handleSubmit}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">
              Chuyên viên Ngân hàng (ANALYST): Chào Gói Vay Mới
            </h3>
            <span className="font-mono text-[11px] text-muted">
              Đồng bộ trực tiếp sang Quầy Chủ Quán
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-xs font-medium text-ink-2">
              <span>Tên Ngân hàng</span>
              <input
                className="h-9 w-full rounded-lg border border-line-strong bg-card px-3 text-xs text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                onChange={(e) => setLenderName(e.target.value)}
                required
                value={lenderName}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-ink-2">
              <span>Tên gói tín dụng</span>
              <input
                className="h-9 w-full rounded-lg border border-line-strong bg-card px-3 text-xs text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                onChange={(e) => setProductName(e.target.value)}
                required
                value={productName}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-ink-2">
              <span>Hạn mức cấp (VND)</span>
              <input
                className="tabular-nums h-9 w-full rounded-lg border border-line-strong bg-card px-3 font-mono text-xs text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                inputMode="numeric"
                onChange={(e) => setMaxAmountMinor(e.target.value)}
                required
                value={maxAmountMinor}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-ink-2">
              <span>Lãi suất (%/năm)</span>
              <input
                className="tabular-nums h-9 w-full rounded-lg border border-line-strong bg-card px-3 font-mono text-xs text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                onChange={(e) => setAnnualInterestRatePercent(e.target.value)}
                required
                step="0.1"
                type="number"
                value={annualInterestRatePercent}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-ink-2">
              <span>Kỳ hạn (tháng)</span>
              <input
                className="tabular-nums h-9 w-full rounded-lg border border-line-strong bg-card px-3 font-mono text-xs text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                max={60}
                min={1}
                onChange={(e) => setTenorMonths(e.target.value)}
                required
                type="number"
                value={tenorMonths}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-ink-2">
              <span>Ghi chú thẩm định</span>
              <input
                className="h-9 w-full rounded-lg border border-line-strong bg-card px-3 text-xs text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                onChange={(e) => setReviewerNote(e.target.value)}
                value={reviewerNote}
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              className="tactile-control min-h-9 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-card hover:opacity-90 disabled:opacity-50"
              disabled={isPending}
              type="submit"
            >
              + Đấu Giá Gói Vay Lên Sàn
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
