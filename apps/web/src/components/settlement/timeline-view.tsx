import type { Timeline } from "@/lib/settlement/contract";
import { formatSettlementAmount } from "@/lib/settlement/format";

const nextSteps: Record<string, [string, string]> = {
  AWAIT_FIRST_SEND: ["Chờ gửi lần đầu", "Kiểm tra lịch chạy của worker và thời gian đủ điều kiện gửi."],
  VERIFY_PROVIDER_RECEIPT: ["Xác minh đối tác đã nhận lệnh", "Tra cứu mã tham chiếu trước khi đề xuất chạy lại."],
  QUERY_FINAL_OUTCOME: ["Chờ kết quả cuối", "Đối tác đã xác nhận tiếp nhận. Tra cứu trạng thái theo mã tham chiếu."],
  WAIT_ACTIVE_LEASE: ["Worker đang xử lý", "Chờ lease kết thúc rồi kiểm tra lại bằng chứng."],
  CHECK_REVERSAL_EVIDENCE: ["Kiểm tra bù trừ", "Đối chiếu bút toán đảo với lý do từ chối của đối tác."],
  CHECK_STATEMENT: ["Kiểm tra sao kê", "Đối chiếu kết quả đối tác với bút toán và dòng sao kê."],
};

function at(timestamp: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(timestamp));
}

export function TimelineView({ evidence }: { evidence: Timeline }) {
  if (!evidence.intents.length && !evidence.rows.length && !evidence.decisions.length) {
    return <p className="text-muted">Không tìm thấy bằng chứng cho mã này.</p>;
  }

  return (
    <div className="space-y-5">
      {evidence.intents.map((intent) => {
        const [title, description] = nextSteps[intent.nextAction] ?? [intent.nextAction, "Kiểm tra bằng chứng mới nhất."];
        return (
          <article key={intent.id} className="panel-surface space-y-3 rounded-xl p-5">
            <h2 className="text-lg font-semibold">{title}</h2>
            <p>{description}</p>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div><dt>Trạng thái nghiệp vụ</dt><dd>{intent.status}</dd></div>
              <div><dt>Trạng thái gửi</dt><dd>{intent.dispatch?.status ?? "Lịch sử chưa xác minh"}</dd></div>
              <div><dt>Xác nhận tiếp nhận</dt><dd>{intent.hasAcknowledgement ? "Đã có" : "Chưa có"}</dd></div>
              <div><dt>Số tiền</dt><dd>{formatSettlementAmount(intent.amountMinor, intent.currency)}</dd></div>
              <div><dt>ID lệnh</dt><dd className="break-all font-mono">{intent.id}</dd></div>
              <div><dt>Mã tham chiếu</dt><dd className="break-all font-mono">{intent.reference ?? "Chưa có"}</dd></div>
              {intent.dispatch && <div><dt>Lần kiểm tra tiếp theo</dt><dd>{at(intent.dispatch.nextActionAt)}</dd></div>}
              {intent.dispatch?.lastError && <div><dt>Lý do cần xử lý</dt><dd>{intent.dispatch.lastError}</dd></div>}
            </dl>
            {intent.journals.length > 0 && (
              <details><summary>Bút toán ({intent.journals.length})</summary>
                {intent.journals.map((journal) => (
                  <div key={journal.id} className="mt-2 break-all text-sm">
                    <p>{journal.sourceOperationType} · {at(journal.effectiveAt)} · {journal.id}</p>
                    <ul className="list-inside list-disc">
                      {journal.postings.map((posting) => (
                        <li key={posting.id}>{posting.direction} {formatSettlementAmount(posting.amountMinor, posting.currency)} · {posting.ledgerAccount.category}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </details>
            )}
          </article>
        );
      })}
      {evidence.timeline.length > 0 && (
        <section className="panel-surface rounded-xl p-5">
          <h2 className="mb-3 text-lg font-semibold">Dòng thời gian</h2>
          <ol className="space-y-2">
            {evidence.timeline.map((entry, index) => (
              <li key={`${entry.id}-${entry.event}-${index}`} className="flex flex-wrap gap-x-3 text-sm">
                <time dateTime={entry.at}>{at(entry.at)}</time><span>{entry.event}</span>
                <span className="break-all font-mono text-muted">{entry.id}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {evidence.rows.length > 0 && (
        <section className="panel-surface rounded-xl p-5">
          <h2 className="mb-3 text-lg font-semibold">Dòng sao kê</h2>
          <ul className="space-y-2">
            {evidence.rows.map((row) => (
              <li key={row.id} className="break-all text-sm">
                {row.externalRowId} · gộp {formatSettlementAmount(row.grossMinor, row.currency)}, phí {formatSettlementAmount(row.feeMinor, row.currency)},
                {" ròng "}{formatSettlementAmount(row.netMinor, row.currency)}
                {" · "}{row.statement.sourceFileId} · bản {row.statement.revision}
              </li>
            ))}
          </ul>
        </section>
      )}
      {evidence.decisions.length > 0 && (
        <section className="panel-surface rounded-xl p-5">
          <h2 className="mb-3 text-lg font-semibold">Quyết định đối soát</h2>
          <ul className="space-y-2">
            {evidence.decisions.map((decision) => (
              <li key={decision.id} className="text-sm">
                {at(decision.createdAt)} · {decision.code} · {decision.run.rulesVersion}
                {" · "}{decision.currentHead ? "Hiện hành" : "Lịch sử"}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-sm text-muted">Hiển thị tối đa {evidence.evidenceLimit} mục mỗi loại bằng chứng.</p>
    </div>
  );
}
