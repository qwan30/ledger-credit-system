import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { until } from "./process-harness";
import { railRequest } from "./rail-evidence";

const orderResult = z.object({ orderId: z.string().uuid(), command: z.object({
  id: z.string().uuid(), reference: z.string(), status: z.literal("PENDING")
}) });
const statementResult = z.object({
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
  rows: z.array(z.object({
    id: z.string(), kind: z.literal("MERCHANT_CAPTURE"), reference: z.string(),
    currency: z.literal("VND"), effectiveAt: z.string().datetime(),
    grossMinor: z.string(), feeMinor: z.string(), netMinor: z.string()
  }))
});
const idSchema = z.object({ id: z.string().uuid() });

export async function prepareMerchantFixture(input: {
  prisma: PrismaClient;
  apiOrigin: string;
  customerToken: string;
  operatorToken: string;
  railOrigin: string;
  railToken: string;
}) {
  async function request<T>(path: string, key: string, token: string, body: object, expected: number, shape: z.ZodType<T>) {
    const response = await fetch(new URL("/api/v1/" + path, input.apiOrigin), {
      method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json", "idempotency-key": key, authorization: `Bearer ${token}` }
    });
    const value: unknown = await response.json();
    assert.equal(response.status, expected, JSON.stringify(value));
    return shape.parse(z.object({ data: z.unknown() }).parse(value).data);
  }
  const startAt = new Date().toISOString();
  const capture = await request("merchant-payments", "mixed-fixture", input.customerToken,
    { amountMinor: "100000", currency: "VND" }, 202, orderResult);
  await until(
    () => input.prisma.merchantPaymentCommand.findUniqueOrThrow({ where: { id: capture.command.id }, select: { status: true } }),
    (command) => command.status === "SETTLED", 20_000, "mixed fixture capture settled"
  );
  const cutoffAt = new Date().toISOString();
  const statement = statementResult.parse(await railRequest(input.railOrigin, input.railToken,
    "/statement?" + new URLSearchParams({ currency: "VND", startAt, cutoffAt }).toString()));
  assert.equal(statement.rows.length, 1);
  const [row] = statement.rows;
  assert.ok(row);
  assert.equal(row.reference, capture.command.reference);
  assert.equal(row.grossMinor, "100000");
  const settlement = <T>(path: string, key: string, body: object, shape: z.ZodType<T>) =>
    request("ops/settlement/" + path, key, input.operatorToken, body, 200, shape);
  const period = await settlement("periods", "mixed-period", {
    provider: "synthetic", kind: "MERCHANT_CAPTURE", currency: "VND", startAt, cutoffAt
  }, idSchema);

  return {
    orderId: capture.orderId,
    captureIntentId: capture.command.id,
    periodId: period.id,
    async closeDuringLoad(waitMs: number) {
      await delay(waitMs);
      const importStarted = performance.now();
      const importedAt = new Date().toISOString();
      const imported = await settlement("statements", "mixed-statement", {
        periodId: period.id, sourceFileId: "mixed-independent-statement", sourceChecksum: statement.checksum,
        sourceLabel: "synthetic", schemaVersion: 1, complete: true,
        control: { rowCount: 1, grossMinor: row.grossMinor, feeMinor: row.feeMinor, netMinor: row.netMinor },
        rows: [{ externalRowId: row.id, reference: row.reference, currency: row.currency, effectiveAt: row.effectiveAt,
          grossMinor: row.grossMinor, feeMinor: row.feeMinor, netMinor: row.netMinor }]
      }, idSchema);
      const importMs = performance.now() - importStarted;
      const closeStarted = performance.now();
      const closed = await settlement(`periods/${period.id}/close`, "mixed-close", {}, idSchema.extend({
        status: z.literal("CLOSED_CLEAR"), coverage: z.literal(true), totals: z.object({
          matched: z.literal(1), unresolved: z.literal(0), statementNetMinor: z.string()
        })
      }));
      assert.equal(closed.totals.statementNetMinor, row.netMinor);
      return {
        importedAt, importMs, closeMs: performance.now() - closeStarted, periodId: period.id,
        receipt: imported.id, close: closed.id, statementChecksum: statement.checksum, totals: closed.totals
      };
    }
  };
}
