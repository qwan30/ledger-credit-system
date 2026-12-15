import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { railRequest } from "./rail-evidence";

export const phase8Id = z.object({ id: z.string().uuid() });
export const phase8Closed = phase8Id.extend({
  status: z.enum(["CLOSED_CLEAR", "CLOSED_WITH_HOLDS", "INCOMPLETE"]), coverage: z.boolean()
});
export const phase8Evidence = z.object({
  attemptCount: z.number().int().nonnegative(),
  acceptanceCount: z.number().int().nonnegative()
});
export const phase8Statement = z.object({
  rows: z.array(z.object({
    id: z.string(), kind: z.string(), reference: z.string(), currency: z.string(),
    grossMinor: z.string(), feeMinor: z.string(), netMinor: z.string(), effectiveAt: z.string().datetime()
  })),
  checksum: z.string()
});

type Phase8StatementRows = z.infer<typeof phase8Statement>["rows"];

export function phase8Http(origin: string) {
  return async <T>(path: string, parser: z.ZodType<T>, options: {
    bearer?: string; headers?: Record<string, string>; key?: string; body?: object; status?: number;
  } = {}): Promise<T> => {
    const response = await fetch(new URL("/api/v1" + path, origin), {
      method: options.body ? "POST" : "GET",
      headers: {
        ...(options.bearer ? { authorization: "Bearer " + options.bearer } : {}),
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...(options.key ? { "Idempotency-Key": options.key } : {}),
        ...(options.headers ?? {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(30_000)
    });
    const body: unknown = await response.json();
    assert.equal(response.status, options.status ?? 200, `${path}: ${JSON.stringify(body)}`);
    return parser.parse(z.object({ data: z.unknown() }).parse(body).data);
  };
}

export function phase8TransferRequest(account: string, provider: "synthetic" | "simulator") {
  return {
    sourceAccountId: account, amount: { currency: "USD", minorUnits: 4_000 },
    destination: { type: "EXTERNAL_BANK", provider, bankCode: "BANK01", accountNumber: "12345678", accountName: "Recovery Fixture" }
  };
}

export async function phase8Send(origin: string, token: string, account: string, provider: "synthetic" | "simulator", key: string) {
  const response = await phase8Http(origin)("/transfers", z.object({ transferRequestId: z.string().uuid() }), {
    bearer: token, body: phase8TransferRequest(account, provider), key, status: 202
  });
  return { id: response.transferRequestId, reference: `${provider}_${response.transferRequestId}` };
}

export async function phase8Close(
  api: string, token: string, rail: string, railToken: string, interval: { startAt: string; cutoffAt: string },
  options: { complete: boolean; alterGross?: boolean; kind?: string }
) {
  const { startAt, cutoffAt } = interval;
  const currency = options.kind === "MERCHANT_CAPTURE" ? "VND" : "USD";
  const kind = options.kind ?? "TRANSFER";
  const query = new URLSearchParams({ startAt, cutoffAt, currency });
  const statement = phase8Statement.parse(await railRequest(rail, railToken, "/statement?" + query.toString()));
  const rows = statement.rows.filter((row) => row.kind === kind).map((row) => options.alterGross
    ? { ...row, grossMinor: (BigInt(row.grossMinor) + 1n).toString(), netMinor: (BigInt(row.netMinor) + 1n).toString() }
    : row);
  const unchangedStatement = !options.alterGross && rows.length === statement.rows.length;
  const total = (key: keyof Pick<Phase8StatementRows[number], "grossMinor" | "netMinor" | "feeMinor">) =>
    rows.reduce((amount, row) => amount + BigInt(row[key]), 0n).toString();
  const request = phase8Http(api);
  const period = await request("/ops/settlement/periods", phase8Id, {
    bearer: token, body: { provider: "synthetic", kind, currency, startAt, cutoffAt }
  });
  const imported = await request("/ops/settlement/statements", phase8Id, {
    bearer: token, body: {
      periodId: period.id, sourceFileId: randomUUID(), sourceLabel: "synthetic", schemaVersion: 1,
      ...(unchangedStatement ? { sourceChecksum: statement.checksum } : {}),
      complete: options.complete, control: {
        rowCount: rows.length, grossMinor: total("grossMinor"), feeMinor: total("feeMinor"), netMinor: total("netMinor")
      },
      rows: rows.map(({ id, reference, currency: rowCurrency, grossMinor, feeMinor, netMinor, effectiveAt }) => ({
        externalRowId: id, reference, currency: rowCurrency, grossMinor, feeMinor, netMinor, effectiveAt
      }))
    }
  });
  const closed = await request(`/ops/settlement/periods/${period.id}/close`, phase8Closed, {
    bearer: token, body: {}, key: randomUUID()
  });
  return { period, imported, closed, rows };
}

const inventoryTables = [
  "transfer_request", "journal_entry", "posting", "balance_projection", "account_statement_projection", "external_transfer_event",
  "payment_dispatch", "payment_dispatch_attempt", "merchant_payment_order", "merchant_payment_command",
  "merchant_payment_observation", "merchant_settlement_receipt", "settlement_period", "settlement_statement",
  "settlement_row", "settlement_run", "settlement_decision_head", "settlement_decision_version",
  "settlement_exception_case", "settlement_proposal", "settlement_close_report"
] as const;

export function phase8Inventory(prisma: PrismaClient) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const result: Record<string, { rows: number; sha256: string }> = {};
    for (const table of inventoryTables) {
      const rows = await tx.$queryRaw<Array<{ data: string }>>`
        SELECT to_jsonb(item)::text AS data FROM ${Prisma.raw(`"${table}"`)} AS item ORDER BY to_jsonb(item)::text
      `;
      const hash = createHash("sha256");
      for (const { data } of rows) hash.update(data).update("\n");
      result[table] = { rows: rows.length, sha256: hash.digest("hex") };
    }
    return result;
  }, { isolationLevel: "RepeatableRead" });
}
