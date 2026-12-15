import assert from "node:assert/strict";
import { z } from "zod";

import { railRequest } from "./rail-evidence";

const row = z.object({
  id: z.string(), reference: z.string(), kind: z.literal("TRANSFER"), currency: z.literal("USD"),
  grossMinor: z.string(), feeMinor: z.string(), netMinor: z.string(), effectiveAt: z.string().datetime()
});
const independentStatement = z.object({
  rows: z.array(row),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  controlTotals: z.object({ rowCount: z.number(), grossMinor: z.string(), feeMinor: z.string(), netMinor: z.string() })
});

export async function closeRecoveredTransfer(input: {
  apiOrigin: string;
  operator: string;
  railOrigin: string;
  railToken: string;
  runId: string;
  reference: string;
  intentId: string;
  acceptedAt: string;
  amount: string;
}) {
  const startAt = new Date(Date.parse(input.acceptedAt) - 60_000).toISOString();
  const cutoffAt = new Date().toISOString();
  const currency = "USD";
  const read = async <T>(path: string, schema: z.ZodType<T>, request?: object): Promise<T> => {
    const response = await fetch(new URL("/api/v1/ops/settlement" + path, input.apiOrigin), {
      method: request ? "POST" : "GET",
      headers: { authorization: `Bearer ${input.operator}`, "content-type": "application/json", "idempotency-key": input.runId },
      ...(request ? { body: JSON.stringify(request) } : {}),
      signal: AbortSignal.timeout(30_000)
    });
    const body: unknown = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return schema.parse(z.object({ data: z.unknown() }).parse(body).data);
  };
  const statementQuery = new URLSearchParams({ currency, startAt, cutoffAt });
  const statement = independentStatement.parse(await railRequest(input.railOrigin, input.railToken, "/statement?" + statementQuery.toString()));
  assert.equal(statement.rows.length, 1);
  const [source] = statement.rows;
  assert.ok(source);
  assert.equal(source.reference, input.reference);
  assert.deepEqual(statement.controlTotals, { rowCount: 1, grossMinor: input.amount, feeMinor: "0", netMinor: input.amount });
  const idSchema = z.object({ id: z.string().uuid() });
  const period = await read("/periods", idSchema, { provider: "synthetic", kind: "TRANSFER", currency, startAt, cutoffAt });
  const imported = await read("/statements", idSchema, {
    periodId: period.id, sourceFileId: input.runId, sourceChecksum: statement.checksum, sourceLabel: "synthetic",
    schemaVersion: 1, complete: true, control: statement.controlTotals,
    rows: [{ externalRowId: source.id, reference: source.reference, currency: source.currency,
      grossMinor: source.grossMinor, feeMinor: source.feeMinor, netMinor: source.netMinor, effectiveAt: source.effectiveAt }]
  });
  const check = await read(`/periods/${period.id}/reconcile`, z.object({
    decisions: z.array(z.object({
      id: z.string().uuid(), code: z.literal("MATCHED"), intentIds: z.array(z.string()), statementRowIds: z.array(z.string())
    }))
  }), { mode: "FULL" });
  assert.equal(check.decisions.length, 1);
  const [decision] = check.decisions;
  assert.ok(decision);
  assert.deepEqual(decision.intentIds, [input.intentId]);
  assert.equal(decision.statementRowIds.length, 1);
  const close = await read(`/periods/${period.id}/close`, z.object({
    id: z.string().uuid(), status: z.literal("CLOSED_CLEAR"), coverage: z.literal(true),
    totals: z.object({ matched: z.literal(1), unresolved: z.literal(0), statementNetMinor: z.string() })
  }), {});
  assert.equal(close.totals.statementNetMinor, input.amount);
  return { periodId: period.id, importedStatementId: imported.id, sourceChecksum: statement.checksum, decision, close };
}
