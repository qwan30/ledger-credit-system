import { useState, type FormEvent } from "react";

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
  A_PRIME: "Hạng A • PRIME",
  B_GROWTH: "Hạng B • GROWTH",
  C_BUILDING: "Hạng C • BUILDING",
};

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
      annualInterestRatePercent: Number.parseFloat(annualInterestRatePercent) || 8.5,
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
      className="space-y-5"
    >
      <div className="rounded-3xl border border-slate-800 bg-slate-950 p-5 text-slate-100 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300">
            {creditPassport.sandboxBadge}
          </span>
          <span className="rounded-lg bg-amber-400/20 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
            {TIER_LABELS[creditPassport.tier]}
          </span>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            <p className="font-mono text-xs tracking-wider text-slate-400 uppercase">
              Hộ Chiếu Tín Dụng Số (Credit Passport)
            </p>
            <div className="flex items-baseline gap-3">
              <span className="tabular-nums text-5xl font-bold tracking-tight text-white">
                {creditPassport.creditScore}
              </span>
              <span className="font-mono text-sm text-slate-400">/ 850 điểm</span>
            </div>
            <div className="pt-1">
              <p className="text-xs text-slate-400">
                Hạn mức tín chấp đề xuất (Không tài sản đảm bảo):
              </p>
              <p className="tabular-nums mt-0.5 text-2xl font-bold text-emerald-400">
                {formatVnd(creditPassport.eligibleUnsecuredLimitMinor)}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5">
              <p className="text-xs text-slate-400">Dòng tiền VietQR sạch</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-white">
                {creditPassport.cleanQrRatioPercent}%
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Xác thực qua Open API TT64
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5">
              <p className="text-xs text-slate-400">Điểm tuân thủ thuế</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-emerald-300">
                {creditPassport.taxComplianceScore}/100
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Chuẩn Nghị định 141/2026
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5">
              <p className="text-xs text-slate-400">Độ ổn định dòng tiền</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-amber-300">
                {creditPassport.cashflowConsistencyScore}/100
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Đối soát khóa sổ hàng đêm
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/60 px-4 py-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-emerald-300">
              🛡 Privacy Shield: Đã ẩn {creditPassport.personalDataHiddenCount}{" "}
              giao dịch chi tiêu cá nhân của chủ hộ
            </p>
            <p className="text-xs text-emerald-100/80">
              Ngân hàng chỉ thẩm định dòng tiền kinh doanh ròng &amp; chữ ký
              SHA-256 — 0% sao kê sinh hoạt gia đình bị lộ.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <span className="block font-mono text-[10px] tracking-wider text-slate-400 uppercase">
              SHA-256 Cryptographic Business Proof
            </span>
            <code className="block truncate font-mono text-xs text-slate-200">
              {creditPassport.sha256ProofHash}
            </code>
          </div>
          <button
            className="tactile-control min-h-9 shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 font-mono text-xs font-medium text-slate-200 hover:bg-slate-700"
            onClick={handleCopyHash}
            type="button"
          >
            {copiedHash ? "Đã chép SHA-256" : "Sao chép mã băm"}
          </button>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-xs font-semibold tracking-wider text-emerald-800 uppercase">
              ANALYST / LENDER PORTAL • Đấu thầu lãi suất minh bạch
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-950">
              Sàn Đấu Giá Hạn Mức Đa Ngân Hàng
            </h2>
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 font-mono text-xs font-semibold text-emerald-900">
            {loanOffers.length} gói vay trực tuyến
          </span>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {loanOffers.map((offer) => {
            const accepted = offer.status === "ACCEPTED";
            return (
              <article
                className={cn(
                  "flex flex-col justify-between rounded-2xl border p-4",
                  accepted
                    ? "border-emerald-600 bg-emerald-50/70"
                    : "border-slate-200 bg-slate-50/50",
                )}
                key={offer.id}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-950">
                      {offer.lenderName}
                    </span>
                    <span className="tabular-nums rounded-md bg-emerald-950 px-2 py-0.5 font-mono text-xs font-bold text-emerald-200">
                      {offer.annualInterestRatePercent}%/năm
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-700">
                    {offer.productName}
                  </p>
                  <p className="tabular-nums text-xl font-bold text-slate-950">
                    {formatVnd(offer.maxAmountMinor)}
                  </p>
                  <p className="font-mono text-xs text-slate-600">
                    Kỳ hạn: {offer.tenorMonths} tháng • Tín chấp 100%
                  </p>
                  {offer.reviewerNote && (
                    <p className="text-xs leading-5 text-slate-600">
                      {offer.reviewerNote}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-2">
                  {accepted ? (
                    <span className="inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white">
                      ✓ Đã giải ngân vào Vốn xoay vòng
                    </span>
                  ) : (
                    <button
                      className="tactile-control min-h-10 w-full rounded-xl bg-slate-950 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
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
          className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4"
          onSubmit={handleSubmit}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Dành cho Chuyên viên Ngân hàng (ANALYST): Chào Gói Vay Mới
            </h3>
            <span className="font-mono text-xs text-slate-500">
              Cập nhật tức thì lên bàn Chủ Quán
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-xs font-medium text-slate-700">
              <span>Tên Ngân hàng</span>
              <input
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-700"
                onChange={(e) => setLenderName(e.target.value)}
                required
                value={lenderName}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-slate-700">
              <span>Tên gói tín dụng</span>
              <input
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-700"
                onChange={(e) => setProductName(e.target.value)}
                required
                value={productName}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-slate-700">
              <span>Hạn mức cấp (VND)</span>
              <input
                className="tabular-nums h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-emerald-700"
                inputMode="numeric"
                onChange={(e) => setMaxAmountMinor(e.target.value)}
                required
                value={maxAmountMinor}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-slate-700">
              <span>Lãi suất (%/năm)</span>
              <input
                className="tabular-nums h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-emerald-700"
                onChange={(e) => setAnnualInterestRatePercent(e.target.value)}
                required
                step="0.1"
                type="number"
                value={annualInterestRatePercent}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-slate-700">
              <span>Kỳ hạn (tháng)</span>
              <input
                className="tabular-nums h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-emerald-700"
                min={1}
                max={60}
                onChange={(e) => setTenorMonths(e.target.value)}
                required
                type="number"
                value={tenorMonths}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-slate-700">
              <span>Ghi chú thẩm định</span>
              <input
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-700"
                onChange={(e) => setReviewerNote(e.target.value)}
                value={reviewerNote}
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              className="tactile-control min-h-10 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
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
