/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashRequestPayload } from "@/common/idempotency/hash-request";
import { ExternalRailSimulatorService } from "@/modules/transfers/external-rail-simulator.service";

import { createTestApp, type TestApp } from "../support/create-test-app";
import { bearerToken, issueAccessToken } from "../support/auth";
import { truncateApplicationTables } from "../support/db";
import { seedDemoData, type SeededDemoData } from "../support/fixtures";
import { waitFor } from "../support/wait";

describe("transfer flows", () => {
  let testApp: TestApp;
  let seeded: SeededDemoData;
  let customerAuthorization: string;
  let opsAuthorization: string;

  beforeAll(async () => {
    testApp = await createTestApp();
  }, 120_000);

  beforeEach(async () => {
    await truncateApplicationTables(testApp.prisma);
    seeded = await seedDemoData(testApp.prisma);
    customerAuthorization = bearerToken(
      await issueAccessToken(testApp.prisma, {
        actorId: seeded.customerId,
        actorType: "CUSTOMER",
        roles: ["CUSTOMER"]
      })
    );
    opsAuthorization = bearerToken(
      await issueAccessToken(testApp.prisma, {
        actorId: "ops-user-1",
        actorType: "OPS",
        roles: ["OPS"],
        audience: "ops-api"
      })
    );
  });

  afterAll(async () => {
    if (testApp) {
      await testApp.close();
    }
  });

  it("settles an internal transfer with exact balance changes and one journal effect", async () => {
    const response = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "transfer-internal-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: seeded.savingsAccountId
        },
        amount: {
          currency: "USD",
          minorUnits: 2_500
        },
        purpose: "Savings top-up"
      });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("SETTLED");

    const [sourceBalance, destinationBalance, ledgerEntries] = await Promise.all([
      testApp.request
        .get(`/api/v1/accounts/${seeded.checkingAccountId}/balance`)
        .set("Authorization", customerAuthorization),
      testApp.request
        .get(`/api/v1/accounts/${seeded.savingsAccountId}/balance`)
        .set("Authorization", customerAuthorization),
      testApp.request
        .get(`/api/v1/accounts/${seeded.checkingAccountId}/ledger-entries`)
        .set("Authorization", customerAuthorization)
    ]);

    expect(sourceBalance.body.data.amount.minorUnits).toBe(247_500);
    expect(destinationBalance.body.data.amount.minorUnits).toBe(1_252_500);
    expect(ledgerEntries.body.data[0]).toMatchObject({
      sourceOperationType: "INTERNAL_TRANSFER",
      amount: {
        currency: "USD",
        minorUnits: 2_500
      },
      direction: "DEBIT",
      runningBalanceMinor: 247_500
    });

    const transferJournalEntries = await testApp.prisma.journalEntry.count({
      where: {
        transferRequestId: response.body.data.transferRequestId
      }
    });
    expect(transferJournalEntries).toBe(1);
  });

  it.each([true, false])("replays the default rail with explicit provider first = %s", async (explicitFirst) => {
    const key = "transfer-default-provider-" + String(explicitFirst);
    const submit = (explicit: boolean) => testApp.request.post("/api/v1/transfers")
      .set("Authorization", customerAuthorization).set("Idempotency-Key", key)
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "EXTERNAL_BANK", ...(explicit ? { provider: "simulator" } : {}),
          bankCode: "BANK01", accountNumber: "12345678", accountName: "Receiver"
        },
        amount: { currency: "USD", minorUnits: explicit ? "101" : 101 }
      });
    const first = await submit(explicitFirst);
    expect(first.status).toBe(202);
    const retry = await submit(!explicitFirst);
    expect(retry.status).toBe(202);
    expect(retry.body.data).toEqual(first.body.data);
    expect(await testApp.prisma.transferRequest.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it("replays the earlier provider-last hash only for the same bank destination", async () => {
    const key = "transfer-previous-provider-order";
    const original = {
      sourceAccountId: seeded.checkingAccountId,
      destination: {
        type: "EXTERNAL_BANK", bankCode: "BANK01", accountNumber: "12345678",
        accountName: "Receiver", provider: "simulator"
      },
      amount: { currency: "USD", minorUnits: "101" }
    };
    const submit = (accountNumber: string) => testApp.request.post("/api/v1/transfers")
      .set("Authorization", customerAuthorization).set("Idempotency-Key", key)
      .send({ ...original, destination: { ...original.destination, accountNumber } });
    const first = await submit("12345678");
    expect(first.status).toBe(202);
    const previous = await testApp.prisma.idempotencyRecord.updateMany({
      where: { key },
      data: { requestHash: hashRequestPayload({ ...original, amount: { currency: "USD", amountMinor: "101" } }) }
    });
    expect(previous.count).toBe(1);
    const replay = await submit("12345678");
    expect(replay.status).toBe(202);
    expect(replay.body.data).toEqual(first.body.data);
    expect((await submit("87654321")).status).toBe(409);
    expect(await testApp.prisma.transferRequest.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it("replays the original transfer response and blocks conflicting payload reuse", async () => {
    const first = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "transfer-replay-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: seeded.savingsAccountId
        },
        amount: {
          currency: "USD",
          minorUnits: 1_000
        }
      });

    const replay = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "transfer-replay-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: seeded.savingsAccountId
        },
        amount: {
          currency: "USD",
          minorUnits: 1_000
        }
      });

    const conflict = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "transfer-replay-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: seeded.savingsAccountId
        },
        amount: {
          currency: "USD",
          minorUnits: 2_000
        }
      });

    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("idempotency_conflict");

    const transferCount = await testApp.prisma.transferRequest.count({
      where: {
        idempotencyKey: "transfer-replay-1"
      }
    });
    expect(transferCount).toBe(1);
  });

  it("settles external transfers asynchronously and compensates rejected submissions exactly once", async () => {
    const settled = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "external-ok-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "EXTERNAL_BANK",
          bankCode: "BANK01",
          accountNumber: "12345601",
          accountName: "Integration Beneficiary"
        },
        amount: {
          currency: "USD",
          minorUnits: 5_000
        }
      });

    expect(settled.status).toBe(202);

    const settledStatus = await waitFor(
      async () =>
        testApp.request
          .get(`/api/v1/transfers/${settled.body.data.transferRequestId}`)
          .set("Authorization", customerAuthorization),
      (response) => response.body.data.status === "SETTLED"
    );

    expect(settledStatus.body.data.status).toBe("SETTLED");

    const rejected = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "external-fail-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "EXTERNAL_BANK",
          bankCode: "BANK01",
          accountNumber: "12345699",
          accountName: "Integration Beneficiary"
        },
        amount: {
          currency: "USD",
          minorUnits: 7_500
        }
      });

    expect(rejected.status).toBe(202);

    const compensatedStatus = await waitFor(
      async () =>
        testApp.request
          .get(`/api/v1/transfers/${rejected.body.data.transferRequestId}`)
          .set("Authorization", customerAuthorization),
      (response) => response.body.data.status === "COMPENSATED"
    );

    expect(compensatedStatus.body.data.status).toBe("COMPENSATED");

    const checkingBalance = await testApp.request
      .get(`/api/v1/accounts/${seeded.checkingAccountId}/balance`)
      .set("Authorization", customerAuthorization);

    expect(checkingBalance.body.data.amount.minorUnits).toBe(245_000);

    const transferJournalEntries = await testApp.prisma.journalEntry.count({
      where: {
        transferRequestId: rejected.body.data.transferRequestId
      }
    });
    expect(transferJournalEntries).toBe(2);
  });

  it.each([
    { accountNumber: "12345601", finalStatus: "SETTLED", providerStatus: "SETTLED", finalBalance: 246_000 },
    { accountNumber: "12345699", finalStatus: "COMPENSATED", providerStatus: "FAILED", finalBalance: 250_000 }
  ])("reconciles a missing callback to $finalStatus with exact journal effects", async ({
    accountNumber, finalStatus, providerStatus, finalBalance
  }) => {
    const simulator = testApp.app.get(ExternalRailSimulatorService);
    const submitTransfer = simulator.submitTransfer.bind(simulator);
    const dropTerminalDelivery = vi.spyOn(simulator, "submitTransfer").mockImplementationOnce(async (transfer) =>
      (await submitTransfer(transfer)).filter((event) => event.eventType === "ACKNOWLEDGED")
    );
    const readBalance = async () => {
      const response = await testApp.request
        .get(`/api/v1/accounts/${seeded.checkingAccountId}/balance`)
        .set("Authorization", customerAuthorization);
      expect(response.status).toBe(200);
      return response.body.data.amount.minorUnits as number;
    };

    expect(await readBalance()).toBe(250_000);
    const created = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "reconcile-missing-callback")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "EXTERNAL_BANK", provider: "simulator", bankCode: "BANK01",
          accountNumber, accountName: "Integration Beneficiary"
        },
        amount: { currency: "USD", minorUnits: 4_000 }
      });
    expect(created.status).toBe(202);
    await waitFor(() => Promise.resolve(dropTerminalDelivery.mock.calls.length), (count) => count === 1);
    expect(dropTerminalDelivery).toHaveBeenCalledTimes(1);
    dropTerminalDelivery.mockRestore();
    const transferRequestId: string = created.body.data.transferRequestId;
    const auditPath = `/api/v1/ops/transfers/${transferRequestId}`;
    const readProviderEvents = () => testApp.request.get(`${auditPath}/external-events`)
      .set("Authorization", opsAuthorization);
    const readEvidence = () => testApp.request.get(`${auditPath}/reconciliation-evidence`)
      .set("Authorization", opsAuthorization);
    const reconcile = () => testApp.request.post(`${auditPath}/reconcile`)
      .set("Authorization", opsAuthorization);
    const callback = (providerEventId: string, status: string) => testApp.request
      .post("/api/v1/integrations/external-rails/simulator/events")
      .set("X-External-Rail-Secret", process.env.EXTERNAL_RAIL_CALLBACK_SECRET ?? "callback-secret")
      .send({ providerEventId, transferRequestId, status });

    const pending = await testApp.request.get(`/api/v1/transfers/${transferRequestId}`)
      .set("Authorization", customerAuthorization);
    expect(pending.body.data.status).toBe("PENDING_EXTERNAL");
    expect(await readBalance()).toBe(246_000);
    const initialEvents = await readProviderEvents();
    expect(initialEvents.status).toBe(200);
    const initialEventRows = initialEvents.body.data as Array<{ eventType: string }>;
    expect(initialEventRows.map((event) => event.eventType).sort())
      .toEqual(["ACKNOWLEDGED", "SUBMITTED"]);

    // Hold the transfer row so both requests reach the PostgreSQL lock before either can finish.
    const race = testApp.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM transfer_request WHERE id = ${transferRequestId}::uuid FOR UPDATE`;
      const [blocker] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      if (!blocker) throw new Error("Unable to identify the transaction holding the transfer lock.");
      const responses = Promise.all([reconcile(), callback("terminal-callback", providerStatus)]);
      await waitFor(
        async () => testApp.prisma.$queryRaw<Array<{ waiting: number }>>`
          WITH RECURSIVE lock_chain(pid) AS (
            SELECT ${blocker.pid}::int
            UNION
            SELECT session.pid FROM pg_stat_activity AS session
            JOIN lock_chain ON lock_chain.pid = ANY(pg_blocking_pids(session.pid))
            WHERE session.datname = current_database() AND session.wait_event_type = 'Lock'
          )
          SELECT (COUNT(*) - 1)::int AS waiting FROM lock_chain
        `,
        ([row]) => (row?.waiting ?? 0) >= 2
      );
      return { responses };
    });
    const [reconciled, lateDelivery] = await (await race).responses;
    expect(reconciled.status).toBe(200);
    expect(lateDelivery.status).toBe(202);
    const repeats = await Promise.all([reconcile(), callback("terminal-callback", providerStatus)]);
    const staleOutcome = await callback("out-of-order-outcome", providerStatus === "FAILED" ? "SETTLED" : "FAILED");
    expect(repeats.map((response) => response.status)).toEqual([200, 202]);
    expect(staleOutcome.status).toBe(202);
    for (const response of [reconciled, lateDelivery, ...repeats, staleOutcome]) {
      expect(response.body.data).toMatchObject({ transferRequestId, status: finalStatus });
    }

    expect(await readBalance()).toBe(finalBalance);
    const journals = await testApp.prisma.journalEntry.findMany({
      where: { transferRequestId },
      include: { postings: { include: { ledgerAccount: true } } }
    });
    const postings = (operation: string) => journals.find((journal) => journal.sourceOperationType === operation)
      ?.postings.map((posting) => [posting.direction, posting.ledgerAccount.accountId === seeded.checkingAccountId,
        posting.amountMinor, posting.currency]);
    expect(journals).toHaveLength(finalStatus === "COMPENSATED" ? 2 : 1);
    expect(postings("INTERBANK_TRANSFER_INITIATED")).toEqual(expect.arrayContaining([
      ["DEBIT", true, 4_000n, "USD"], ["CREDIT", false, 4_000n, "USD"]
    ]));
    expect(postings("INTERBANK_TRANSFER_INITIATED")).toHaveLength(2);
    if (finalStatus === "COMPENSATED") {
      expect(postings("INTERBANK_TRANSFER_COMPENSATION")).toEqual(expect.arrayContaining([
        ["DEBIT", false, 4_000n, "USD"], ["CREDIT", true, 4_000n, "USD"]
      ]));
      expect(postings("INTERBANK_TRANSFER_COMPENSATION")).toHaveLength(2);
    }
    const events = await readProviderEvents();
    const finalEventRows = events.body.data as Array<{ providerEventId: string }>;
    expect(finalEventRows.filter((event) => event.providerEventId === "terminal-callback"))
      .toHaveLength(1);
    const audit = await testApp.request.get("/api/v1/ops/audit-events")
      .set("Authorization", opsAuthorization)
      .query({ resourceId: transferRequestId });
    expect(audit.status).toBe(200);
    const recordedActions = audit.body.data as Array<{ actionType: string; metadata: object }>;
    expect(recordedActions.filter((entry) =>
      entry.actionType === (finalStatus === "SETTLED" ? "transfer.settled" : "transfer.compensated")
    )).toHaveLength(1);
    expect(recordedActions).toContainEqual(expect.objectContaining({
      actionType: "transfer.external_outcome_conflict",
      metadata: expect.objectContaining({ providerEventId: "out-of-order-outcome", currentStatus: finalStatus })
    }));

    const evidence = await readEvidence();
    expect(evidence.status).toBe(200);
    expect(evidence.headers["cache-control"]).toBe("no-store");
    expect(evidence.body.data).toMatchObject({
      transfer: {
        id: transferRequestId, status: finalStatus, amountMinor: "4000", currency: "USD",
        externalRailProvider: "simulator", externalReference: pending.body.data.externalReference
      },
      providerAcknowledgementEventId: expect.any(String),
      conflictingTerminalEvent: {
        provider: "simulator", providerEventId: "out-of-order-outcome",
        eventType: providerStatus === "FAILED" ? "SETTLED" : "FAILED"
      },
      decisionCode: "CHECK_PROVIDER_STATEMENT",
      truncated: { providerEvents: false, journal: false, audit: false }
    });
    expect(evidence.body.data.audit).toEqual(expect.arrayContaining([
      expect.objectContaining({ actionType: "transfer.external_outcome_ignored" })
    ]));
    expect(evidence.body.data.journal).toHaveLength(journals.length);
    for (const journal of journals) {
      expect(evidence.body.data.journal).toContainEqual({
        id: journal.id,
        effectiveAt: journal.effectiveAt.toISOString(),
        sourceOperationType: journal.sourceOperationType,
        postings: [...journal.postings].sort((a, b) => a.id.localeCompare(b.id)).map((posting) => ({
          id: posting.id,
          direction: posting.direction,
          amountMinor: "4000",
          currency: "USD",
          ledgerAccount: { category: posting.ledgerAccount.category }
        }))
      });
    }
    expect(evidence.text).not.toContain(accountNumber);
    expect(evidence.text).not.toMatch(/Integration Beneficiary|"(payload|metadata|actorId|accountId)"/);
    expect((await readEvidence()).body).toEqual(evidence.body);
    expect(await readBalance()).toBe(finalBalance);
    expect(await testApp.prisma.journalEntry.count({ where: { transferRequestId } })).toBe(journals.length);
    expect(await testApp.prisma.externalTransferEvent.count({ where: { transferRequestId } })).toBe(finalEventRows.length);
    expect(await testApp.prisma.auditEvent.count({
      where: { resourceType: "transfer_request", resourceId: transferRequestId }
    })).toBe(recordedActions.length);
  });

  it("supports multiple external rail providers for outbound transfers", async () => {
    const response = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "external-mock-bank-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "EXTERNAL_BANK",
          provider: "mock-bank",
          bankCode: "BANK02",
          accountNumber: "87654321",
          accountName: "Mock Bank Beneficiary"
        },
        amount: {
          currency: "USD",
          minorUnits: 3_500
        }
      });

    expect(response.status).toBe(202);

    const settled = await waitFor(
      async () =>
        testApp.request
          .get(`/api/v1/transfers/${response.body.data.transferRequestId}`)
          .set("Authorization", customerAuthorization),
      (transferResponse) => transferResponse.body.data.status === "SETTLED"
    );

    expect(settled.body.data).toMatchObject({
      status: "SETTLED",
      externalRailProvider: "mock-bank"
    });
  });
});
