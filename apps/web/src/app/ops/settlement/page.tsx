import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";

import { TimelineView } from "@/components/settlement/timeline-view";
import {
  canProposeRedrive, caseDetailSchema, caseListSchema, dispatchReviewSchema, lookupFields, lookupLabels, periodDetailSchema,
  periodListSchema, readLookup, timelineSchema, uuidSchema, type CaseDetail, type PeriodDetail,
} from "@/lib/settlement/contract";
import { formatSettlementAmount } from "@/lib/settlement/format";
import { readOperatorDisplay, SettlementApiError, settlementErrorMessage, settlementRequest } from "@/lib/settlement/server";
import { registerPeriod, updateCase, updatePeriod } from "./actions";

const root = "/ops/settlement";
const panel = "panel-surface space-y-3 rounded-xl p-5";
const inputStyle = "rounded border border-border bg-card px-3 py-2 text-sm";
const buttonStyle = "rounded bg-ink px-4 py-2 text-sm text-white";

function CommandFields({ id, field, action }: { id: string; field: string; action: string }) {
  return <>
    <input type="hidden" name={field} value={id} />
    <input type="hidden" name="action" value={action} />
    <input type="hidden" name="idempotencyKey" value={randomUUID()} />
  </>;
}

function CasePanel({ item, actor, canWrite }: { item: CaseDetail; actor: string | null; canWrite: boolean }) {
  return (
    <section className={panel} aria-label="Chi tiết case">
      <h2 className="text-lg font-semibold">{item.code} · {item.status}</h2>
      <p>{formatSettlementAmount(item.exposureMinor, item.currency)} · Hạn xử lý <time dateTime={item.dueAt}>{item.dueAt}</time></p>
      <p>Phụ trách {item.assignedActorId ?? "Chưa phân công"}</p>
      {item.decision.intentIds.map((id) => (
        <Link key={id} className="block break-all underline" href={`${root}?field=intentId&value=${id}`}>{id}</Link>
      ))}
      {canWrite && item.status !== "CLOSED" && <>
        <form action={updateCase} className="flex flex-wrap items-end gap-2">
          <CommandFields id={item.id} field="caseId" action="assign" />
          <label className="grid gap-1">ID người phụ trách<input className={inputStyle} name="assignedActorId" defaultValue={item.assignedActorId ?? ""} /></label>
          <label className="grid gap-1">Lý do phân công<input className={inputStyle} name="reason" minLength={5} maxLength={500} required /></label>
          <button className={buttonStyle}>Lưu phân công</button>
        </form>
        {item.status === "OPEN" && <form action={updateCase} className="flex flex-wrap items-end gap-2">
          <CommandFields id={item.id} field="caseId" action="propose" />
          <label className="grid gap-1">Đề xuất<select name="decision" className={inputStyle}>
            <option value="APPROVE_HOLD">Giữ khoản treo khi chốt kỳ</option>
            {canProposeRedrive(item.code, item.decision.intentIds) && <option value="REDRIVE">Chạy lại xác minh / gửi</option>}
          </select></label>
          <label className="grid gap-1">Lý do đề xuất<input className={inputStyle} name="reason" minLength={5} maxLength={500} required /></label>
          <button className={buttonStyle}>Gửi đề xuất</button>
        </form>}
      </>}
      <h3 className="font-semibold">Đề xuất và phê duyệt</h3>
      <ul className="space-y-3">
        {item.proposals.map((proposal) => (
          <li key={proposal.id} className="border-t border-border pt-2 text-sm">
            <p>{proposal.action} · {proposal.reason}</p>
            <p>Người đề xuất {proposal.proposedBy}</p>
            {proposal.approvedBy && <p>Người duyệt {proposal.approvedBy} · {proposal.approvedAt}</p>}
            {!proposal.approvedBy && <p>Chờ duyệt</p>}
            {canWrite && item.status === "OPEN" && !proposal.approvedBy &&
              proposal.decisionId === item.decisionId && proposal.proposedBy !== actor && (
                <form action={updateCase} className="mt-2">
                  <CommandFields id={item.id} field="caseId" action="approve" />
                  <input type="hidden" name="proposalId" value={proposal.id} />
                  <button className={buttonStyle}>Phê duyệt</button>
                </form>
              )}
          </li>
        ))}
      </ul>
      <h3 className="font-semibold">Lịch sử case</h3>
      <ul>{item.history.map((entry) => <li key={entry.id}>{entry.occurredAt} · {entry.actionType} · {entry.actorId ?? "Hệ thống"}</li>)}</ul>
    </section>
  );
}

function PeriodPanel({ period, canWrite }: { period: PeriodDetail; canWrite: boolean }) {
  return (
    <section className={panel} aria-label="Chi tiết kỳ">
      <h2 className="text-lg font-semibold">{period.kind} · {period.currency} · {period.status}</h2>
      <p className="break-words">Nguồn {period.provider} · Từ {period.startAt} đến cutoff {period.cutoffAt}</p>
      {canWrite && <div className="flex flex-wrap items-end gap-4">
        <form action={updatePeriod} className="flex flex-wrap items-end gap-2">
          <CommandFields id={period.id} field="periodId" action="import" />
          <label className="grid gap-1">Sao kê JSON<input className={inputStyle} name="statement" type="file" accept=".json,application/json" required /></label>
          <button className={buttonStyle}>Nhập sao kê</button>
        </form>
        <form action={updatePeriod} className="flex flex-wrap items-end gap-2">
          <CommandFields id={period.id} field="periodId" action="reconcile" />
          <label className="grid gap-1">Phạm vi<select className={inputStyle} name="mode">
            <option value="INCREMENTAL">Phần thay đổi</option><option value="FULL">Toàn kỳ</option>
          </select></label>
          <button className={buttonStyle}>Đối soát</button>
        </form>
        <form action={updatePeriod}><CommandFields id={period.id} field="periodId" action="close" />
          <button className={buttonStyle}>Lập báo cáo chốt kỳ</button>
        </form>
      </div>}
      <h3 className="font-semibold">Phiên bản sao kê</h3>
      <ul>{period.statements.map((statement) => <li className="break-all" key={statement.id}>
        Bản {statement.revision} · {statement.sourceFileId} · {statement.rowCount} dòng · {statement.complete ? "Đủ dữ liệu" : "Thiếu dữ liệu"} · {statement.id}
      </li>)}</ul>
      <h3 className="font-semibold">Lịch sử chốt kỳ</h3>
      <ul>{period.closes.map((entry) => <li key={entry.id} className="py-1">
        {entry.status} · {entry.coverage ? "Đủ sao kê" : "Chưa đủ sao kê"} · {entry.totals.matched} mục khớp
        {" · "}{formatSettlementAmount(entry.totals.heldExposureMinor, entry.totals.currency)} đã duyệt giữ · {entry.createdAt}
      </li>)}</ul>
      <h3 className="font-semibold">Lượt đối soát</h3>
      <ul>{period.runs.map((run) => <li key={run.id}>{run.mode} · {run.keyCount} mục · {run.changedCount} thay đổi · {run.rulesVersion}</li>)}</ul>
    </section>
  );
}

export default async function SettlementPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const lookup = readLookup(params.field, params.value);
  const periodId = uuidSchema.safeParse(params.periodId);
  const caseId = uuidSchema.safeParse(params.caseId);
  const identity = await readOperatorDisplay();
  const load = () => Promise.all([
    settlementRequest("/periods", periodListSchema),
    settlementRequest(periodId.success ? `/cases?periodId=${periodId.data}` : "/cases", caseListSchema),
    lookup ? settlementRequest(`/timeline?${new URLSearchParams({ [lookup.field]: lookup.value })}`, timelineSchema) : null,
    periodId.success ? settlementRequest(`/periods/${periodId.data}`, periodDetailSchema) : null,
    caseId.success ? settlementRequest(`/cases/${caseId.data}`, caseDetailSchema) : null,
    settlementRequest("/dispatch-review", dispatchReviewSchema),
  ]);
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (error) {
    if (error instanceof SettlementApiError && [401, 403].includes(error.status)) redirect("/ops/login");
    return <main className="mx-auto max-w-6xl p-6"><h1>Đối soát và quyết toán</h1>
      <p role="alert">{settlementErrorMessage(error instanceof SettlementApiError ? error.code : "service_unavailable")}</p>
      <Link className="underline" href={root}>Quay lại danh sách</Link>
    </main>;
  }
  const [periods, cases, timeline, period, item, dispatchReview] = data;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <h1 className="text-3xl font-semibold">Đối soát và quyết toán</h1>
      {params.error && <p role="alert">{settlementErrorMessage(params.error)}</p>}
      <form className={`${panel} flex flex-wrap items-end gap-3`} action={root}>
        <label className="grid gap-1">Tìm theo<select className={inputStyle} name="field" defaultValue={lookup?.field}>
          {lookupFields.map((field) => <option key={field} value={field}>{lookupLabels[field]}</option>)}
        </select></label>
        <label className="grid flex-1 gap-1">Mã tìm kiếm<input className={inputStyle} name="value" defaultValue={lookup?.value} maxLength={160} required /></label>
        <button className={buttonStyle}>Xem bằng chứng</button>
      </form>
      {!lookup && params.value && <p role="alert">Mã tìm kiếm chưa hợp lệ.</p>}
      {timeline && <TimelineView evidence={timeline} />}
      {item && <CasePanel item={item} actor={identity.actorId} canWrite={identity.canWrite} />}
      {period && <PeriodPanel period={period} canWrite={identity.canWrite} />}
      <section className={panel}>
        <h2 className="text-lg font-semibold">Kỳ quyết toán</h2>
        <ul className="space-y-2">{periods.map((entry) => <li key={entry.id}>
          <Link className="underline" href={`${root}?periodId=${entry.id}`}>
            {entry.provider} · {entry.kind} · {entry.currency} · {entry.cutoffAt} · {entry.status}
          </Link>
        </li>)}</ul>
        {identity.canWrite && <details>
          <summary>Đăng ký kỳ</summary>
          <form action={registerPeriod} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="grid gap-1">Nguồn<input className={inputStyle} name="provider" defaultValue="synthetic" required maxLength={64} /></label>
            <label className="grid gap-1">Luồng<select className={inputStyle} name="kind">
              {["TRANSFER", "MERCHANT_CAPTURE", "MERCHANT_REFUND", "MERCHANT_PAYOUT"].map((kind) => <option key={kind}>{kind}</option>)}
            </select></label>
            <label className="grid gap-1">Loại tiền<input className={inputStyle} name="currency" defaultValue="VND" size={3} maxLength={3} required /></label>
            <label className="grid gap-1">Bắt đầu (ISO 8601)<input className={inputStyle} name="startAt" placeholder="2026-12-11T00:00:00+07:00" required /></label>
            <label className="grid gap-1">Cutoff (ISO 8601)<input className={inputStyle} name="cutoffAt" placeholder="2026-12-12T00:00:00+07:00" required /></label>
            <button className={buttonStyle}>Tạo kỳ</button>
          </form>
        </details>}
      </section>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Sai lệch cần xử lý</h2>
        {cases.exposureByCurrency.map((exposure) => <p key={exposure.currency}>Giá trị đang treo {formatSettlementAmount(exposure.exposureMinor, exposure.currency)}</p>)}
        {!cases.cases.length && <p>Chưa có case trong phạm vi đang xem.</p>}
        <ul className="space-y-2">{cases.cases.map((entry) => <li key={entry.id}>
          <Link className="underline" href={`${root}?caseId=${entry.id}&periodId=${entry.periodId}`}>
            {entry.code} · {formatSettlementAmount(entry.exposureMinor, entry.currency)} · {entry.status}
            {" · "}<span className="break-all font-mono">{entry.id}</span>
          </Link>
          {" · "}{entry.overdue ? "Quá hạn" : `Tuổi ${Math.floor(entry.ageMs / 60_000)} phút`}
        </li>)}</ul>
      </section>
      {dispatchReview.length > 0 && <section className={panel}>
        <h2 className="text-lg font-semibold">Lệnh cần xác minh</h2>
        <ul className="space-y-2">{dispatchReview.map((entry) => <li key={entry.intentId} className="break-all">
          <Link className="underline" href={`${root}?field=intentId&value=${entry.intentId}`}>{entry.reference}</Link>
          {" · "}{formatSettlementAmount(entry.amountMinor, entry.currency)} · {entry.reason ?? "Kiểm tra tiếp nhận"}
        </li>)}</ul>
      </section>}
    </main>
  );
}
