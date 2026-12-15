/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MerchantPaymentsService } from "@/modules/merchant-payments/merchant-payments.service";

import { createRailSimulator } from "../../scripts/payment-rail-simulator/server";
import { bearerToken, issueAccessToken } from "../support/auth";
import { createTestApp, type TestApp } from "../support/create-test-app";
import { truncateApplicationTables } from "../support/db";
import { createCustomerWithAccount, seedDemoData } from "../support/fixtures";
import { waitFor } from "../support/wait";

const railToken = "merchant-test-rail-token";
const callbackSecret = "merchant-test-callback-token";
const base = "/api/v1/merchant-payments";

describe("merchant payment accounting", () => {
  let app: TestApp;
  let provider: Awaited<ReturnType<typeof createRailSimulator>>;
  let ownerToken: string;
  let directory: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "merchant-settlement-test-"));
    provider = await createRailSimulator({ port: 0, storePath: join(directory, "rail.jsonl"), token: railToken });
    vi.stubEnv("SUPPORTED_CURRENCIES", "VND,USD");
    vi.stubEnv("PAYMENT_RAIL_SIMULATOR_URL", provider.origin);
    vi.stubEnv("PAYMENT_RAIL_SIMULATOR_TOKEN", railToken);
    vi.stubEnv("PAYMENT_RAIL_SIMULATOR_CONTRACT", "synthetic-dedup-24h-v1");
    vi.stubEnv("EXTERNAL_RAIL_CALLBACK_SECRET", callbackSecret);
    app = await createTestApp();
  }, 120_000);

  beforeEach(async () => {
    await truncateApplicationTables(app.prisma);
    const { customerId } = await seedDemoData(app.prisma);
    ownerToken = bearerToken(await issueAccessToken(app.prisma, {
      actorId: customerId, actorType: "CUSTOMER", roles: ["CUSTOMER"]
    }));
  });

  afterAll(async () => {
    await app?.close();
    await provider?.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  const order = (key: string, amountMinor = "100000") => app.request.post(base)
    .set("Authorization", ownerToken).set("Idempotency-Key", key).send({ amountMinor, currency: "VND" });
  const getOrder = (id: string, token = ownerToken) => app.request.get(base + "/" + id).set("Authorization", token);
  const send = (id: string, route: string, key: string, body: object = {}) => app.request
    .post(base + "/" + id + "/" + route)
    .set("Authorization", ownerToken).set("Idempotency-Key", key).send(body);
  const journals = (operation: string) => app.prisma.journalEntry.findMany({
    where: { sourceOperationType: operation },
    include: { postings: { include: { ledgerAccount: true } } }
  });
  const expectJournal = async (
    operation: string,
    expected: Array<[string, bigint, string]>
  ) => {
    const [journal, ...duplicates] = await journals(operation);
    expect(duplicates).toHaveLength(0);
    expect(journal?.effectKey).toBe(journal?.idempotencyKey);
    expect(journal?.effectKey).toMatch(/^merchant-/);
    expect(journal?.postings.map((line) => [line.direction, line.amountMinor, line.ledgerAccount.category]).sort())
      .toEqual(expected.sort());
  };

  it("captures once with exact postings, preserves idempotent results, and isolates merchant access", async () => {
    const [first, replay] = await Promise.all([order("merchant-order"), order("merchant-order")]);
    expect(first.status).toBe(202);
    expect(replay.body).toEqual(first.body);
    expect((await order("merchant-order", "100001")).status).toBe(409);
    expect((await order("invalid-amount", "1.1")).status).toBe(422);
    const orderId: string = first.body.data.orderId;
    await waitFor(() => getOrder(orderId), (response) => response.body.data.status === "CAPTURED", 12_000);
    await expectJournal("MERCHANT_CAPTURE", [
      ["DEBIT", 100_000n, "MERCHANT_RECEIVABLE"], ["CREDIT", 100_000n, "MERCHANT_PAYABLE"]
    ]);
    const other = await createCustomerWithAccount(app.prisma);
    const otherToken = bearerToken(await issueAccessToken(app.prisma, {
      actorId: other.customerId, actorType: "CUSTOMER", roles: ["CUSTOMER"]
    }));
    expect((await getOrder(orderId, otherToken)).status).toBe(404);
    expect((await send(orderId, "payouts", "early-payout")).status).toBe(409);
  });

  it("limits competing refunds to the capture and books a settled refund exactly once", async () => {
    const response = await order("refund-capture");
    expect(response.status).toBe(202);
    const orderId: string = response.body.data.orderId;
    await waitFor(() => getOrder(orderId), (reply) => reply.body.data.status === "CAPTURED", 12_000);
    const [a, b] = await Promise.all([
      send(orderId, "refunds", "refund-one", { amountMinor: "60000" }),
      send(orderId, "refunds", "refund-two", { amountMinor: "60000" })
    ]);
    expect([a.status, b.status].sort()).toEqual([202, 409]);
    const winner = a.status === 202 ? "refund-one" : "refund-two";
    const original = a.status === 202 ? a.body : b.body;
    expect((await send(orderId, "refunds", winner, { amountMinor: "60000" })).body).toEqual(original);
    await waitFor(() => getOrder(orderId), (reply) => reply.body.data.refundedMinor === "60000", 12_000);
    await expectJournal("MERCHANT_REFUND", [
      ["DEBIT", 60_000n, "MERCHANT_PAYABLE"], ["CREDIT", 60_000n, "MERCHANT_BANK_CASH"]
    ]);
  });

  it("receives net cash and books the fee without reducing the merchant payable, then pays and refunds", async () => {
    const response = await order("fee-capture");
    expect(response.status).toBe(202);
    const orderId: string = response.body.data.orderId;
    const captureId: string = response.body.data.command.id;
    await waitFor(() => getOrder(orderId), (reply) => reply.body.data.status === "CAPTURED", 12_000);
    const capture = await app.prisma.merchantPaymentCommand.findUniqueOrThrow({ where: { id: captureId } });
    const payments = app.app.get(MerchantPaymentsService);
    const operator = bearerToken(await issueAccessToken(app.prisma, {
      actorType: "OPS", actorId: randomUUID(), roles: ["OPS"], audience: "ops-api"
    }));
    const ops = (path: string, body: object) => app.request.post("/api/v1/ops/settlement" + path)
      .set("Authorization", operator).send(body);
    const startAt = capture.providerEffectiveAt!.toISOString();
    const cutoffAt = new Date().toISOString();
    const period = await ops("/periods", { provider: "synthetic", kind: "MERCHANT_CAPTURE", currency: "VND", startAt, cutoffAt });
    expect(period.status).toBe(200);
    const periodId: string = period.body.data.id;
    const query = new URLSearchParams({ currency: "VND", startAt, cutoffAt });
    const railFile = await (await fetch(provider.origin + "/statement?" + query.toString(), {
      headers: { authorization: "Bearer " + railToken }
    })).json() as { rows: Array<{ id: string; reference: string; effectiveAt: string }> };
    const source = railFile.rows.find(({ reference }) => reference === capture.reference)!;
    const statement = (fileId: string, grossMinor: string, netMinor: string, replacesStatementId?: string) => ops("/statements", {
      periodId, sourceFileId: fileId, sourceLabel: "synthetic", schemaVersion: 1, complete: true,
      ...(replacesStatementId ? { replacesStatementId } : {}),
      control: { rowCount: 1, grossMinor, netMinor, feeMinor: "2000" },
      rows: [{ externalRowId: source.id, reference: source.reference, effectiveAt: source.effectiveAt,
        currency: "VND", grossMinor, netMinor, feeMinor: "2000" }]
    });
    const reconcile = () => ops(`/periods/${periodId}/reconcile`, { mode: "FULL" });
    const matched = await statement("original-receipt", "100000", "98000");
    expect(matched.status).toBe(200);
    expect((await reconcile()).body.data.decisions[0].code).toBe("MATCHED");
    const originalReceiptId: string = matched.body.data.id;
    const contradicted = await statement("revised-receipt", "100001", "98001", originalReceiptId);
    expect(contradicted.status).toBe(200);
    expect((await send(orderId, "payouts", "payout-during-revision")).status).toBe(409);
    expect((await reconcile()).body.data.decisions[0].code).not.toBe("MATCHED");
    expect((await send(orderId, "payouts", "payout-after-mismatch")).status).toBe(409);
    const revisedReceiptId: string = contradicted.body.data.id;
    expect((await statement("confirmed-receipt", "100000", "98000", revisedReceiptId)).status).toBe(200);
    expect((await reconcile()).body.data.decisions[0].code).toBe("MATCHED");
    const receipt = {
      captureCommandId: captureId,
      statementRowId: randomUUID(),
      grossMinor: 100_000n,
      feeMinor: 2_000n,
      netMinor: 98_000n,
      effectiveAt: capture.providerEffectiveAt ?? new Date()
    };
    expect(await app.prisma.$transaction((tx) => payments.recordMerchantSettlementReceipt(tx, receipt))).toBe("VERIFIED");
    expect(await app.prisma.$transaction((tx) => payments.recordMerchantSettlementReceipt(tx, {
      ...receipt, statementRowId: randomUUID()
    }))).toBe("VERIFIED");
    expect(await app.prisma.$transaction((tx) => payments.recordMerchantSettlementReceipt(tx, {
      ...receipt, feeMinor: 2_001n, netMinor: 97_999n
    }))).toBe("CONFLICT");
    await expectJournal("MERCHANT_SETTLEMENT_RECEIPT", [
      ["DEBIT", 98_000n, "MERCHANT_BANK_CASH"], ["DEBIT", 2_000n, "MERCHANT_PROCESSING_EXPENSE"],
      ["CREDIT", 100_000n, "MERCHANT_RECEIVABLE"]
    ]);
    const payout = await send(orderId, "payouts", "fee-payout");
    expect(payout.status).toBe(202);
    expect(payout.body.data.command.amountMinor).toBe("100000");
    await waitFor(() => getOrder(orderId), (reply) =>
      (reply.body.data.commands as Array<{ kind: string; status: string }>).some(({ kind, status }) =>
        kind === "MERCHANT_PAYOUT" && status === "SETTLED"), 12_000);
    await expectJournal("MERCHANT_PAYOUT", [
      ["DEBIT", 100_000n, "MERCHANT_PAYABLE"], ["CREDIT", 100_000n, "MERCHANT_BANK_CASH"]
    ]);
    const refund = await send(orderId, "refunds", "refund-after-payout", { amountMinor: "100000" });
    expect(refund.status).toBe(202);
    await waitFor(() => getOrder(orderId), (reply) => reply.body.data.refundedMinor === "100000", 12_000);
    await expectJournal("MERCHANT_REFUND", [
      ["DEBIT", 100_000n, "MERCHANT_REFUND_RECEIVABLE"], ["CREDIT", 100_000n, "MERCHANT_BANK_CASH"]
    ]);
  });

  it("rejects an unsigned callback and preserves contradictory signed evidence without posting again", async () => {
    const response = await order("callback-capture");
    expect(response.status).toBe(202);
    const orderId: string = response.body.data.orderId;
    const captured = await waitFor(() => getOrder(orderId), (reply) => reply.body.data.status === "CAPTURED", 12_000);
    const capture = captured.body.data.commands[0] as { reference: string };
    const event = {
      status: "REJECTED", reference: capture.reference, eventId: randomUUID(),
      amountMinor: "100000", currency: "VND", feeMinor: "2000", effectiveAt: new Date().toISOString()
    };
    const callback = () => app.request.post("/api/v1/integrations/merchant-payments/synthetic/events");
    const signature = (input: typeof event) => createHmac("sha256", callbackSecret)
      .update(JSON.stringify(input)).digest("hex");
    expect((await callback().send(event)).status).toBe(401);
    expect((await callback().set("X-Rail-Signature", signature(event)).send(event)).status).toBe(202);
    const conflicting = { ...event, amountMinor: "100001" };
    expect((await callback().set("X-Rail-Signature", signature(conflicting)).send(conflicting)).status).toBe(409);
    expect((await getOrder(orderId)).body.data.status).toBe("CAPTURED");
    expect(await journals("MERCHANT_CAPTURE")).toHaveLength(1);
  });
});
