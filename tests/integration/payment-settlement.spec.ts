import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Response } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PaymentDispatchService } from "@/modules/payment-dispatch/payment-dispatch.service";

import { createRailSimulator } from "../../scripts/payment-rail-simulator/server";
import { bearerToken, issueAccessToken } from "../support/auth";
import { createTestApp, type TestApp } from "../support/create-test-app";
import { truncateApplicationTables } from "../support/db";
import { seedDemoData } from "../support/fixtures";
import { waitFor } from "../support/wait";

type StatementLine = {
  externalRowId: string;
  reference: string;
  currency: string;
  grossMinor: string;
  feeMinor: string;
  netMinor: string;
  effectiveAt: string;
};

type Statement = { id: string; revision: number; previousId: string | null };
type PeriodWindow = { id: string; startAt: string; cutoffAt: string; currency: string };
type Decision = { id: string; code: string; intentIds: string[]; exposureMinor: string };
type Case = { id: string; key: string; status: string; exposureMinor: string; assignedActorId: string | null };
type Reconciliation = { run: { mode: string; changedCount: number }; decisions: Decision[] };

const base = "/api/v1/ops/settlement";
const railToken = "settlement-fixture-rail-token";

function data<T>(response: Response, status = 200): T {
  expect(response.status, response.text).toBe(status);
  return (response.body as { data: T }).data;
}

describe("settlement evidence, reconciliation and Operations closure", () => {
  let running: TestApp;
  let provider: Awaited<ReturnType<typeof createRailSimulator>>;
  let director: string;
  let approver: string;
  let auditor: string;
  let otherActorId: string;
  let customer: string;
  let checkingAccountId: string;
  let savingsAccountId: string;
  let directory: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "ledger-settlement-proof-"));
    provider = await createRailSimulator({ port: 0, storePath: join(directory, "provider.jsonl"), token: railToken });
    vi.stubEnv("SUPPORTED_CURRENCIES", "USD,VND");
    vi.stubEnv("PAYMENT_RAIL_SIMULATOR_URL", provider.origin);
    vi.stubEnv("PAYMENT_RAIL_SIMULATOR_TOKEN", railToken);
    running = await createTestApp();
  }, 120_000);

  beforeEach(async () => {
    await truncateApplicationTables(running.prisma);
    const seeded = await seedDemoData(running.prisma);
    checkingAccountId = seeded.checkingAccountId;
    savingsAccountId = seeded.savingsAccountId;
    otherActorId = randomUUID();
    const op = async (actorId: string, actorType: "OPS" | "AUDITOR") => bearerToken(await issueAccessToken(running.prisma, {
      actorId, actorType, roles: [actorType], audience: "ops-api"
    }));
    director = await op(randomUUID(), "OPS");
    approver = await op(otherActorId, "OPS");
    auditor = await op(randomUUID(), "AUDITOR");
    customer = bearerToken(await issueAccessToken(running.prisma, {
      actorId: seeded.customerId, actorType: "CUSTOMER", roles: ["CUSTOMER"]
    }));
  });

  afterAll(async () => {
    await running?.close();
    await provider?.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  const get = (path: string, token = director) => running.request.get(base + path).set("Authorization", token);
  const post = (path: string, body: object, key?: string, token = director) => {
    const call = running.request.post(base + path).set("Authorization", token).send(body);
    return key ? call.set("Idempotency-Key", key) : call;
  };

  async function createTransfer(accountId: string, amountMinor: string, key: string) {
    return data<{ transferRequestId: string }>(await running.request.post("/api/v1/transfers")
      .set("Authorization", customer).set("Idempotency-Key", key).send({
        sourceAccountId: accountId, destination: {
          type: "EXTERNAL_BANK", provider: "synthetic", bankCode: "BANK01", accountNumber: "12345601",
          accountName: "Settlement Test Beneficiary"
        }, amount: { currency: "USD", minorUnits: amountMinor }
      }), 202).transferRequestId;
  }

  async function registerPeriod(kind: string, currency: string, startAt: Date, cutoffAt = new Date()) {
    return data<PeriodWindow>(await post("/periods", {
      provider: "synthetic", kind, currency, startAt: startAt.toISOString(), cutoffAt: cutoffAt.toISOString()
    }));
  }

  async function providerRows(period: PeriodWindow, kind: string): Promise<StatementLine[]> {
    const query = new URLSearchParams({ currency: period.currency, startAt: period.startAt, cutoffAt: period.cutoffAt });
    const response = await fetch(`${provider.origin}/statement?${query}`, {
      headers: { Authorization: `Bearer ${railToken}` }
    });
    expect(response.status).toBe(200);
    const file = await response.json() as { rows: Array<Omit<StatementLine, "externalRowId"> & { kind: string; id: string }> };
    return file.rows.filter((line) => line.kind === kind).map((row) => ({
      externalRowId: row.id, reference: row.reference, grossMinor: row.grossMinor,
      feeMinor: row.feeMinor, netMinor: row.netMinor, currency: row.currency, effectiveAt: row.effectiveAt
    }));
  }

  function statement(periodId: string, sourceFileId: string, rows: StatementLine[], complete: boolean, replacesStatementId?: string) {
    const total = (field: "grossMinor" | "feeMinor" | "netMinor") => rows.reduce((sum, row) => sum + BigInt(row[field]), 0n).toString();
    return {
      periodId, sourceFileId, complete, sourceLabel: "synthetic", schemaVersion: 1, rows,
      control: { rowCount: rows.length, grossMinor: total("grossMinor"), feeMinor: total("feeMinor"), netMinor: total("netMinor") },
      ...(replacesStatementId ? { replacesStatementId } : {})
    };
  }

  const reconcile = async (periodId: string, mode: "FULL" | "INCREMENTAL" = "INCREMENTAL") =>
    data<Reconciliation>(await post(`/periods/${periodId}/reconcile`, { mode }));
  const close = async (id: string, key: string) =>
    data<{ id: string; status: string; coverage: boolean; totals: { exposureMinor: string; heldExposureMinor: string } }>(
      await post(`/periods/${id}/close`, {}, key));
  const cases = async (id: string) => data<{ cases: Case[]; exposureByCurrency: Array<{ currency: string; exposureMinor: string }> }>(
    await get(`/cases?periodId=${id}`, auditor));

  it("flags offsetting lines, records four-eyes approval, and closes/reopens the same cases across statement revisions", async () => {
    const start = new Date(Date.now() - 1000);
    const ids = await Promise.all([
      createTransfer(checkingAccountId, "100000", "settlement-left"),
      createTransfer(savingsAccountId, "200000", "settlement-right")
    ]);
    await waitFor(() => running.prisma.transferRequest.count({
      where: { id: { in: ids }, status: "SETTLED" }
    }), (count) => count === 2, 12_000);
    const period = await registerPeriod("TRANSFER", "USD", start);
    const clean = await providerRows(period, "TRANSFER");
    expect(clean.map((row) => row.grossMinor).sort()).toEqual(["100000", "200000"]);
    const corrected = (delta: bigint) => clean.map((row) => {
      const gross = BigInt(row.grossMinor) + (row.grossMinor === "100000" ? delta : -delta);
      return { ...row, grossMinor: gross.toString(), netMinor: gross.toString() };
    });
    const journalsBefore = await running.prisma.journalEntry.findMany({
      where: { transferRequestId: { in: ids } }, include: { postings: true }, orderBy: { id: "asc" }
    });
    expect(journalsBefore).toHaveLength(4);
    expect((await close(period.id, "missing-file")).status).toBe("INCOMPLETE");

    const partial = data<Statement>(await post("/statements", statement(period.id, "partial-file", clean.slice(0, 1), false)));
    expect((await close(period.id, "partial-file")).coverage).toBe(false);
    const wrong = statement(period.id, "balanced-wrong-lines", corrected(10_000n), true, partial.id);
    expect(wrong.control.netMinor).toBe("300000");
    const [importA, importB] = await Promise.all([post("/statements", wrong), post("/statements", wrong)]);
    const revision = data<Statement>(importA);
    expect(data<Statement>(importB)).toEqual(revision);
    expect(revision).toMatchObject({ revision: 2, previousId: partial.id });
    expect((await post("/statements", { ...wrong, control: { ...wrong.control, rowCount: 1 } })).status).toBe(400);
    expect((await post("/statements", statement(period.id, "stale-parent", clean, true, partial.id))).status).toBe(409);

    const incremental = await reconcile(period.id);
    expect(incremental.run.mode).toBe("INCREMENTAL");
    expect(incremental.decisions.map(({ code, exposureMinor }) => [code, exposureMinor])).toEqual([
      ["AMOUNT_MISMATCH", "10000"], ["AMOUNT_MISMATCH", "10000"]
    ]);
    expect((await reconcile(period.id, "FULL")).decisions.map(({ id }) => id)).toEqual(incremental.decisions.map(({ id }) => id));
    const original = await cases(period.id);
    expect(original.cases).toHaveLength(2);
    expect(original.exposureByCurrency).toEqual([{ currency: "USD", exposureMinor: "20000" }]);
    expect((await get(`/cases?periodId=${period.id}`, customer)).status).toBe(403);
    expect((await post(`/cases/${original.cases[0]!.id}/assign`, { assignedActorId: null, reason: "Test reassignment" }, undefined, auditor)).status).toBe(403);
    const assigned = data<Case>(await post(`/cases/${original.cases[0]!.id}/assign`, {
      assignedActorId: otherActorId, reason: "Assign to second operator"
    }));
    expect(assigned.assignedActorId).toBe(otherActorId);

    for (const item of original.cases) {
      const proposal = data<{ id: string }>(await post(`/cases/${item.id}/proposals`, {
        action: "APPROVE_HOLD", reason: "Difference reserved until provider revision"
      }, `propose-${item.id}`));
      const path = `/cases/${item.id}/proposals/${proposal.id}/approve`;
      expect((await post(path, {}, "self")).status).toBe(403);
      const [approval, retry] = await Promise.all([
        post(path, {}, "reviewed", approver), post(path, {}, "reviewed", approver)
      ]);
      expect(data(approval)).toEqual(data(retry));
      expect((await post(path, {}, "different-key", approver)).status).toBe(409);
    }
    const held = await close(period.id, "held-close");
    expect(held).toMatchObject({ status: "CLOSED_WITH_HOLDS", coverage: true, totals: { heldExposureMinor: "20000" } });
    expect(await close(period.id, "held-close")).toEqual(held);

    const replacement = data<Statement>(await post("/statements", statement(period.id, "corrected-lines", clean, true, revision.id)));
    expect((await reconcile(period.id)).decisions.every((decision) => decision.code === "MATCHED")).toBe(true);
    expect((await close(period.id, "clear-close")).status).toBe("CLOSED_CLEAR");
    expect((await cases(period.id)).cases.every(({ status }) => status === "CLOSED")).toBe(true);

    const late = data<Statement>(await post("/statements", statement(period.id, "late-correction", corrected(10_000n), true, replacement.id)));
    expect(late).toMatchObject({ revision: 4, previousId: replacement.id });
    expect((await get(`/periods/${period.id}`)).body).toMatchObject({ data: { status: "REOPENED" } });
    await reconcile(period.id);
    const reopened = await cases(period.id);
    expect(reopened.cases.map(({ id }) => id).sort()).toEqual(original.cases.map(({ id }) => id).sort());
    expect(reopened.cases.every(({ status }) => status === "OPEN")).toBe(true);
    expect(reopened.exposureByCurrency).toEqual([{ currency: "USD", exposureMinor: "20000" }]);
    expect((await close(period.id, "reopened-close")).status).toBe("INCOMPLETE");
    expect(await running.prisma.journalEntry.findMany({
      where: { transferRequestId: { in: ids } }, include: { postings: true }, orderBy: { id: "asc" }
    })).toEqual(journalsBefore);
    const detail = data<{ history: Array<{ actionType: string }> }>(await get(`/cases/${reopened.cases[0]!.id}`));
    expect(detail.history.map(({ actionType }) => actionType)).toEqual(expect.arrayContaining([
      "settlement.case_opened", "settlement.case_closed", "settlement.case_reopened", "settlement.case_action_approved"
    ]));
  }, 30_000);

  it("rejects malformed statement money before attempting an import", async () => {
    const period = await registerPeriod("TRANSFER", "USD", new Date(Date.now() - 60_000));
    const input = statement(period.id, "invalid-money", [], true);
    const reply = await post("/statements", { ...input, control: { ...input.control, grossMinor: "not-money" } });
    expect(reply.status).toBe(422);
    expect(await running.prisma.settlementStatement.count({ where: { periodId: period.id } })).toBe(0);
  });

  it("posts the merchant fee from complete provider statement evidence exactly once and preserves an incomplete close", async () => {
    const start = new Date(Date.now() - 1000);
    const created = data<{ command: { id: string } }>(await running.request.post("/api/v1/merchant-payments")
      .set("Authorization", customer).set("Idempotency-Key", "settlement-merchant-capture")
      .send({ currency: "VND", amountMinor: "100000" }), 202);
    await waitFor(() => running.prisma.merchantPaymentCommand.findUniqueOrThrow({ where: { id: created.command.id } }),
      ({ status }) => status === "SETTLED", 12_000);
    const period = await registerPeriod("MERCHANT_CAPTURE", "VND", start);
    const clean = await providerRows(period, "MERCHANT_CAPTURE");
    expect(clean).toHaveLength(1);
    expect(clean[0]).toMatchObject({ grossMinor: "100000", feeMinor: "2000", netMinor: "98000" });
    const partial = data<Statement>(await post("/statements", statement(period.id, "merchant-partial", clean, false)));
    expect((await close(period.id, "merchant-partial")).status).toBe("INCOMPLETE");
    expect(await running.prisma.merchantSettlementReceipt.count()).toBe(0);

    data<Statement>(await post("/statements", statement(period.id, "merchant-complete", clean, true, partial.id)));
    expect((await reconcile(period.id)).decisions[0]?.code).toBe("MATCHED");
    expect((await close(period.id, "merchant-complete")).status).toBe("CLOSED_CLEAR");
    const [receipt, ...duplicates] = await running.prisma.merchantSettlementReceipt.findMany({
      include: { journalEntry: { include: { postings: { include: { ledgerAccount: true } } } } }
    });
    expect(duplicates).toHaveLength(0);
    expect(receipt?.journalEntry.postings.map(({ direction, amountMinor, ledgerAccount }) =>
      [direction, amountMinor, ledgerAccount.category]).sort()).toEqual([
      ["CREDIT", 100_000n, "MERCHANT_RECEIVABLE"],
      ["DEBIT", 2_000n, "MERCHANT_PROCESSING_EXPENSE"],
      ["DEBIT", 98_000n, "MERCHANT_BANK_CASH"]
    ]);
    const evidence = data<{ rows: Array<{ id: string }>; timeline: Array<{ event: string }> }>(
      await get(`/timeline?intentId=${created.command.id}`, auditor));
    expect(evidence.rows).toHaveLength(2);
    expect(evidence.timeline.map(({ event }) => event)).toEqual(expect.arrayContaining([
      "CLAIM_SUBMIT", "SETTLED", "MERCHANT_CAPTURE", "MERCHANT_SETTLEMENT_RECEIPT", "STATEMENT_ROW_IMPORTED", "MATCHED"
    ]));
  }, 30_000);

  it("separates definitely unsent from uncertain and rejects a redrive while a worker owns the lease", async () => {
    const dispatcher = running.app.get(PaymentDispatchService);
    const claim = dispatcher.claim.bind(dispatcher);
    const gate = vi.spyOn(dispatcher, "claim").mockResolvedValue([]);
    try {
      const first = await createTransfer(checkingAccountId, "100", "ops-definitely-unsent");
      const second = await createTransfer(checkingAccountId, "200", "ops-possibly-sent");
      const businessAt = new Date(Date.now() - 60 * 60_000);
      await running.prisma.transferRequest.updateMany({ where: { id: { in: [first, second] } }, data: { createdAt: businessAt } });
      await running.prisma.paymentDispatch.updateMany({ where: { intentId: second }, data: {
        status: "UNKNOWN", firstSendAt: businessAt, nextActionAt: new Date(Date.now() + 60_000)
      } });
      const period = await registerPeriod("TRANSFER", "USD", new Date(businessAt.getTime() - 1000),
        new Date(businessAt.getTime() + 1000));
      const operationsStart = performance.now();
      const next = async (id: string) => data<{
        intents: Array<{ nextAction: string; hasAcknowledgement: boolean }>; timeline: Array<{ event: string }>;
      }>(await get(`/timeline?intentId=${id}`, auditor));
      const [ready, unknown] = await Promise.all([next(first), next(second)]);
      expect(ready.intents[0]).toMatchObject({ nextAction: "AWAIT_FIRST_SEND", hasAcknowledgement: false });
      expect(unknown.intents[0]).toMatchObject({ nextAction: "VERIFY_PROVIDER_RECEIPT", hasAcknowledgement: false });
      expect(ready.timeline.map(({ event }) => event)).toContain("LOCAL_INTENT_SAVED");
      expect(performance.now() - operationsStart).toBeGreaterThan(0);
      const full = await reconcile(period.id, "FULL");
      expect(full.decisions.map(({ code }) => code).sort()).toEqual(["AWAITING_FIRST_SEND", "SUBMISSION_UNCERTAIN"]);
      const firstTransfer = await running.prisma.transferRequest.findUniqueOrThrow({ where: { id: first } });
      const exception = (await cases(period.id)).cases.find(({ key }) =>
        key === `reference:${firstTransfer.externalReference}`);
      expect(exception).toBeDefined();
      const proposal = data<{ id: string }>(await post(`/cases/${exception!.id}/proposals`, {
        action: "REDRIVE", reason: "Resume verified unsent payment"
      }, "redrive-proposal"));
      const [worker] = await claim();
      expect(worker?.dispatch.intentId).toBe(first);
      const path = `/cases/${exception!.id}/proposals/${proposal.id}/approve`;
      const refused = await post(path, {}, "redrive-approved", approver);
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ error: { code: "dispatch_lease_active" } });
      await running.prisma.paymentDispatch.update({ where: { id: worker!.dispatch.id }, data: {
        leaseExpiresAt: new Date(Date.now() - 1)
      } });
      const [approval, duplicate] = await Promise.all([
        post(path, {}, "redrive-approved", approver), post(path, {}, "redrive-approved", approver)
      ]);
      expect(data(approval)).toEqual(data(duplicate));
      expect(await running.prisma.paymentDispatch.count({ where: { intentId: first } })).toBe(1);
      expect(await running.prisma.paymentDispatchAttempt.count({ where: { dispatchId: worker!.dispatch.id, action: "SUBMIT" } })).toBe(1);
      expect(await running.prisma.journalEntry.count({ where: { transferRequestId: first } })).toBe(1);
    } finally {
      gate.mockRestore();
    }
  }, 30_000);
});
