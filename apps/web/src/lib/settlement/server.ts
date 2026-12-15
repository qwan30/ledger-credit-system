import { z } from "zod";

import { apiFetch } from "@/lib/api/client";
import { readSession } from "@/lib/auth/session";

export class SettlementApiError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(code);
  }
}

const responseError = z.object({ error: z.object({ code: z.string() }) });

export async function settlementRequest<T>(path: string, data: z.ZodType<T>, options?: {
  body?: unknown;
  write?: boolean;
  idempotencyKey?: string;
}): Promise<T> {
  const { accessToken } = await readSession();
  if (!accessToken) throw new SettlementApiError(401, "authentication_required");
  let response: Response;
  try {
    response = await apiFetch(`/ops/settlement${path}`, {
      method: options?.write ? "POST" : "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(options?.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
      },
      ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(35_000),
    });
  } catch {
    throw new SettlementApiError(503, "service_unavailable");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = responseError.safeParse(body);
    throw new SettlementApiError(response.status, error.success ? error.data.error.code : "unexpected_response");
  }
  const envelope = z.object({ data: z.unknown() }).safeParse(body);
  if (!envelope.success) throw new SettlementApiError(502, "unexpected_response");
  const parsed = data.safeParse(envelope.data.data);
  if (!parsed.success) throw new SettlementApiError(502, "unexpected_response");
  return parsed.data;
}

const displayIdentity = z.object({ sub: z.string(), roles: z.array(z.string()) });

export async function readOperatorDisplay() {
  const { accessToken } = await readSession();
  const claims = accessToken?.split(".")[1];
  if (!claims) return { actorId: null, canWrite: false };
  try {
    const { sub, roles } = displayIdentity.parse(JSON.parse(Buffer.from(claims, "base64url").toString("utf8")));
    return { actorId: sub, canWrite: roles.some((role) => role === "OPS" || role === "ADMIN") };
  } catch {
    return { actorId: null, canWrite: false };
  }
}

const failureMessages: Record<string, string> = {
  validation_error: "Dữ liệu chưa đúng định dạng. Kiểm tra các trường và thử lại.",
  settlement_period_overlap: "Khoảng thời gian trùng với một kỳ đã đăng ký.",
  settlement_self_approval: "Đề xuất cần được một người khác duyệt.",
  settlement_proposal_stale: "Bằng chứng đã thay đổi. Kiểm tra phiên bản case hiện tại.",
  settlement_case_not_open: "Case hiện không mở cho đề xuất mới.",
  settlement_case_closed: "Case đã đóng trước khi có thể phân công.",
  settlement_invalid_assignee: "Chọn ID của một tài khoản Ops đang hoạt động.",
  settlement_case_cannot_redrive: "Bằng chứng hiện tại chưa đủ điều kiện đề xuất chạy lại.",
  settlement_redrive_already_processed: "Quyết định hiện tại đã có một lần chạy lại được duyệt.",
  dispatch_lease_active: "Worker đang xử lý công việc. Kiểm tra lại sau khi lease kết thúc.",
  statement_file_conflict: "Mã file đã gắn với dữ liệu khác.",
  statement_revision_conflict: "Bản sửa phải khai báo ID sao kê hiện tại mà nó thay thế.",
  statement_controls_mismatch: "Tổng kiểm soát không khớp với các dòng sao kê.",
  statement_row_outside_period: "Dòng sao kê phải thuộc kỳ và có đúng loại tiền.",
  statement_row_arithmetic: "Từng dòng sao kê phải thỏa gộp trừ phí bằng ròng.",
  statement_duplicate_row: "Sao kê chứa mã dòng bị lặp.",
  invalid_statement_file: "Tải lên file JSON hợp lệ có dung lượng tối đa 900 KB.",
  service_unavailable: "Chưa kết nối được dịch vụ đối soát. Thử lại sau.",
};

export function settlementErrorMessage(code: string) {
  return Object.hasOwn(failureMessages, code) ? failureMessages[code] : "Thao tác chưa hoàn tất. Kiểm tra bằng chứng hiện tại và thử lại.";
}
