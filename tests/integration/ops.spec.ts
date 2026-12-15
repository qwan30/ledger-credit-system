/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AppConfigService } from "@/common/config/app-config.service";
import { PrismaService } from "@/common/prisma/prisma.service";
import { PaymentDispatchService } from "@/modules/payment-dispatch/payment-dispatch.service";

import { createTestApp, type TestApp } from "../support/create-test-app";
import { bearerToken, issueAccessToken } from "../support/auth";
import { truncateApplicationTables } from "../support/db";
import { seedDemoData, type SeededDemoData } from "../support/fixtures";
import { waitFor } from "../support/wait";

describe("ops endpoints", () => {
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

  it("blocks customer tokens from privileged ops endpoints", async () => {
    const response = await testApp.request
      .get("/api/v1/ops/audit-events")
      .set("Authorization", customerAuthorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("forbidden");
  });

  it("allows ops users to inspect transfers and related audit events", async () => {
    const transfer = await testApp.request
      .post("/api/v1/transfers")
      .set("Authorization", customerAuthorization)
      .set("Idempotency-Key", "ops-transfer-1")
      .send({
        sourceAccountId: seeded.checkingAccountId,
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: seeded.savingsAccountId
        },
        amount: {
          currency: "USD",
          minorUnits: 1_500
        }
      });

    const [opsTransfer, auditEvents] = await Promise.all([
      testApp.request
        .get(`/api/v1/ops/transfers/${transfer.body.data.transferRequestId}`)
        .set("Authorization", opsAuthorization),
      testApp.request
        .get("/api/v1/ops/audit-events")
        .query({
          resourceType: "transfer_request",
          resourceId: transfer.body.data.transferRequestId
        })
        .set("Authorization", opsAuthorization)
    ]);

    expect(opsTransfer.status).toBe(200);
    expect(opsTransfer.body.data.transferRequestId).toBe(transfer.body.data.transferRequestId);
    expect(auditEvents.status).toBe(200);
    expect(auditEvents.body.data.length).toBeGreaterThan(0);
  });

  it("redrives historical transfers for verification without treating them as never sent", async () => {
    const pendingTransfer = await testApp.prisma.transferRequest.create({
      data: {
        transferType: "INTERBANK",
        status: "PENDING_EXTERNAL",
        sourceAccountId: seeded.checkingAccountId,
        amountMinor: 3_500n,
        currency: "USD",
        idempotencyKey: "ops-redrive-1",
        requestHash: "ops-redrive-hash-1",
        correlationId: "corr-redrive-1",
        externalReference: "sim_redrive_1",
        externalRailProvider: "simulator",
        destinationExternalBankCode: "BANK01",
        destinationExternalAccountNumber: "12345601",
        destinationExternalAccountName: "Ops Beneficiary"
      }
    });

    const postRedrive = () => testApp.request.post(`/api/v1/ops/transfers/${pendingTransfer.id}/redrive`)
      .set("Authorization", opsAuthorization);
    expect((await postRedrive()).status).toBe(400);
    const redrive = await postRedrive().set("Idempotency-Key", "redrive-legacy-1");
    expect(redrive.status).toBe(202);
    const repeat = await postRedrive().set("Idempotency-Key", "redrive-legacy-1");
    expect(repeat.body).toEqual(redrive.body);

    const events = await testApp.request
      .get(`/api/v1/ops/transfers/${pendingTransfer.id}/external-events`)
      .set("Authorization", opsAuthorization);

    expect(events.status).toBe(200);
    expect(events.body.data).toEqual([]);
    const attempt = await waitFor(
      () => testApp.prisma.paymentDispatchAttempt.findFirst({ where: { dispatch: { intentId: pendingTransfer.id } } }),
      (row) => row !== null
    );
    expect(attempt?.action).toBe("QUERY");
    expect(await testApp.prisma.paymentDispatch.findFirst({ where: { intentId: pendingTransfer.id } }))
      .toMatchObject({ firstSendAt: null, contractVersion: "legacy-unknown" });
    await waitFor(
      () => testApp.prisma.paymentDispatch.findFirst({ where: { intentId: pendingTransfer.id } }),
      (row) => row?.status === "UNKNOWN" && row.leaseExpiresAt === null
    );
    await testApp.prisma.paymentDispatch.update({
      where: { intentId_kind: { intentId: pendingTransfer.id, kind: "TRANSFER" } },
      data: { verificationDeadlineAt: new Date(0), nextActionAt: new Date(0) }
    });
    await waitFor(
      () => testApp.prisma.paymentDispatch.findFirst({ where: { intentId: pendingTransfer.id } }),
      (row) => row?.status === "REVIEW"
    );
    const review = await testApp.request.get("/api/v1/ops/settlement/dispatch-review").set("Authorization", opsAuthorization);
    expect(review.status).toBe(200);
    expect(review.body.data).toContainEqual(expect.objectContaining({
      intentId: pendingTransfer.id, amountMinor: "3500", reason: "VERIFICATION_DEADLINE_EXPIRED"
    }));
    expect(await testApp.prisma.paymentDispatchAttempt.count({
      where: { dispatch: { intentId: pendingTransfer.id }, action: "SUBMIT" }
    })).toBe(0);
  });

  it("keeps an acknowledged command query-only when Ops redrives it after review", async () => {
    const dispatch = testApp.app.get(PaymentDispatchService);
    const kind = "ACK_TEST";
    let submissions = 0;
    dispatch.register(kind, {
      retryWindowMs: () => 24 * 60 * 60 * 1_000,
      submit: () => { submissions += 1; return Promise.resolve("ACKNOWLEDGED"); },
      query: () => Promise.resolve("UNKNOWN")
    });
    const intentId = crypto.randomUUID();
    const timestamp = new Date();
    const work = await testApp.prisma.paymentDispatch.create({
      data: { intentId, kind, provider: "synthetic", reference: "ack-review-" + intentId,
        contractVersion: "synthetic-dedup-24h-v1", status: "REVIEW", firstSendAt: timestamp,
        acknowledgedAt: timestamp }
    });
    await testApp.prisma.$transaction((tx) => dispatch.redrive(tx, { kind, intentId }));
    const after = await waitFor(() => testApp.prisma.paymentDispatch.findUniqueOrThrow({
      where: { id: work.id }, include: { attempts: true }
    }), ({ attempts }) => !!attempts[0]?.completedAt);
    expect(after.status).toBe("ACKNOWLEDGED");
    expect(after.acknowledgedAt).toEqual(timestamp);
    expect(after.attempts.map(({ action }) => action)).toEqual(["QUERY"]);
    expect(submissions).toBe(0);
  });

  it("fences a stale worker after a second worker recovers its expired lease", async () => {
    const prisma = testApp.app.get(PrismaService);
    const config = testApp.app.get(AppConfigService);
    const older = new PaymentDispatchService(prisma, config);
    const newer = new PaymentDispatchService(prisma, config);
    const kind = "LEASE_TEST";
    const intentId = crypto.randomUUID();
    let markEntered: () => void;
    let releaseOlder: (value: "UNKNOWN") => void;
    const entered = new Promise<void>((resolve) => { markEntered = resolve; });
    const release = new Promise<"UNKNOWN">((resolve) => { releaseOlder = resolve; });
    older.register(kind, {
      retryWindowMs: () => 0,
      submit: () => { markEntered(); return release; },
      query: () => Promise.reject(new Error("The older worker should only submit once."))
    });
    newer.register(kind, {
      retryWindowMs: () => 0,
      submit: () => Promise.reject(new Error("The new worker must verify receipt.")),
      query: () => Promise.resolve("FINAL")
    });
    const work = await prisma.paymentDispatch.create({ data: {
      intentId, kind, reference: "lease-race-" + intentId, provider: "synthetic", contractVersion: "synthetic-no-dedup-v1"
    } });
    const firstAttempt = older.drain();
    try {
      await entered;
      expect(await prisma.paymentDispatch.findUnique({ where: { id: work.id } })).toMatchObject({ status: "SENDING", leaseVersion: 1 });
      await prisma.paymentDispatch.update({ where: { id: work.id }, data: { leaseExpiresAt: new Date(0) } });
      await newer.drain();
    } finally {
      releaseOlder!("UNKNOWN");
      await firstAttempt;
    }
    const final = await prisma.paymentDispatch.findUniqueOrThrow({
      where: { id: work.id }, include: { attempts: { orderBy: { leaseVersion: "asc" } } }
    });
    expect(final).toMatchObject({ status: "FINAL", leaseVersion: 2, leaseExpiresAt: null });
    expect(final.attempts.map(({ action, result }) => [action, result])).toEqual([
      ["SUBMIT", "LEASE_EXPIRED"], ["QUERY", "FINAL"]
    ]);
  });

  it("limits reconciliation evidence to authorized roles and validates interbank IDs", async () => {
    const pending = await testApp.prisma.transferRequest.create({
      data: {
        transferType: "INTERBANK",
        status: "PENDING_EXTERNAL",
        sourceAccountId: seeded.checkingAccountId,
        amountMinor: 9_007_199_254_740_993n,
        currency: "USD",
        idempotencyKey: "ops-evidence-pending",
        requestHash: "ops-evidence-hash",
        correlationId: "ops-evidence-corr"
      }
    });
    const internal = await testApp.prisma.transferRequest.create({
      data: {
        transferType: "INTERNAL",
        status: "RECEIVED",
        sourceAccountId: seeded.checkingAccountId,
        destinationAccountId: seeded.savingsAccountId,
        amountMinor: 1n,
        currency: "USD",
        idempotencyKey: "ops-evidence-internal",
        requestHash: "ops-evidence-internal-hash",
        correlationId: "ops-evidence-internal-corr"
      }
    });
    const evidence = (id: string) =>
      testApp.request.get(`/api/v1/ops/transfers/${id}/reconciliation-evidence`);
    expect((await evidence(pending.id)).status).toBe(401);
    expect((await evidence(pending.id).set("Authorization", customerAuthorization)).status).toBe(403);
    const invalid = await evidence("not-a-uuid").set("Authorization", opsAuthorization);
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe("validation_error");
    for (const id of [internal.id, crypto.randomUUID()]) {
      const missing = await evidence(id).set("Authorization", opsAuthorization);
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe("transfer_not_found");
    }

    const wrongProviderAck = {
      transferRequestId: pending.id, eventType: "ACKNOWLEDGED" as const, provider: "mock-bank",
      providerEventId: "unrelated-provider-ack", payload: { internal: "hidden" }
    };
    await testApp.prisma.externalTransferEvent.create({ data: wrongProviderAck });
    for (const role of ["AUDITOR", "ADMIN"] as const) {
      const authorization = bearerToken(await issueAccessToken(testApp.prisma, {
        actorId: `evidence-${role}`, actorType: role, roles: [role], audience: "ops-api"
      }));
      const response = await evidence(pending.id).set("Authorization", authorization);
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        transfer: {
          status: "PENDING_EXTERNAL", amountMinor: "9007199254740993",
          externalRailProvider: "simulator", externalReference: null
        },
        decisionCode: "VERIFY_SUBMISSION", providerAcknowledgementEventId: null,
        conflictingTerminalEvent: null, journal: [], audit: []
      });
      expect(response.text).not.toContain("hidden");
    }

    const acknowledgement = await testApp.prisma.externalTransferEvent.create({
      data: {
        ...wrongProviderAck, provider: "simulator", providerEventId: "correct-provider-ack",
        createdAt: new Date("2026-01-01T00:00:00Z")
      }
    });
    await testApp.prisma.externalTransferEvent.createMany({
      data: Array.from({ length: 51 }, (_, i) => ({
        transferRequestId: pending.id, eventType: "SUBMITTED", provider: "simulator",
        providerEventId: `evidence-submission-${i}`, payload: {}, createdAt: new Date("2026-01-02T00:00:00Z")
      }))
    });
    const response = await evidence(pending.id).set("Authorization", opsAuthorization);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      decisionCode: "WAIT_FOR_PROVIDER", providerAcknowledgementEventId: acknowledgement.id,
      truncated: { providerEvents: true, journal: false, audit: false }
    });
    const events = response.body.data.providerEvents as Array<{ id: string; createdAt: string }>;
    expect(events).toHaveLength(50);
    expect(events.map((event) => event.id)).not.toContain(acknowledgement.id);
    expect(events).toEqual([...events].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
    ));
  });

  it("limits reconciliation evidence to authorized roles and validates interbank IDs", async () => {
    const pending = await testApp.prisma.transferRequest.create({
      data: {
        transferType: "INTERBANK",
        status: "PENDING_EXTERNAL",
        sourceAccountId: seeded.checkingAccountId,
        amountMinor: 9_007_199_254_740_993n,
        currency: "USD",
        idempotencyKey: "ops-evidence-pending",
        requestHash: "ops-evidence-hash",
        correlationId: "ops-evidence-corr"
      }
    });
    const internal = await testApp.prisma.transferRequest.create({
      data: {
        transferType: "INTERNAL",
        status: "RECEIVED",
        sourceAccountId: seeded.checkingAccountId,
        destinationAccountId: seeded.savingsAccountId,
        amountMinor: 1n,
        currency: "USD",
        idempotencyKey: "ops-evidence-internal",
        requestHash: "ops-evidence-internal-hash",
        correlationId: "ops-evidence-internal-corr"
      }
    });
    const evidence = (id: string) =>
      testApp.request.get(`/api/v1/ops/transfers/${id}/reconciliation-evidence`);
    expect((await evidence(pending.id)).status).toBe(401);
    expect((await evidence(pending.id).set("Authorization", customerAuthorization)).status).toBe(403);
    const invalid = await evidence("not-a-uuid").set("Authorization", opsAuthorization);
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe("validation_error");
    for (const id of [internal.id, crypto.randomUUID()]) {
      const missing = await evidence(id).set("Authorization", opsAuthorization);
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe("transfer_not_found");
    }

    const wrongProviderAck = {
      transferRequestId: pending.id, eventType: "ACKNOWLEDGED" as const, provider: "mock-bank",
      providerEventId: "unrelated-provider-ack", payload: { internal: "hidden" }
    };
    await testApp.prisma.externalTransferEvent.create({ data: wrongProviderAck });
    for (const role of ["AUDITOR", "ADMIN"] as const) {
      const authorization = bearerToken(await issueAccessToken(testApp.prisma, {
        actorId: `evidence-${role}`, actorType: role, roles: [role], audience: "ops-api"
      }));
      const response = await evidence(pending.id).set("Authorization", authorization);
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        transfer: {
          status: "PENDING_EXTERNAL", amountMinor: "9007199254740993",
          externalRailProvider: "simulator", externalReference: null
        },
        decisionCode: "VERIFY_SUBMISSION", providerAcknowledgementEventId: null,
        conflictingTerminalEvent: null, journal: [], audit: []
      });
      expect(response.text).not.toContain("hidden");
    }

    const acknowledgement = await testApp.prisma.externalTransferEvent.create({
      data: {
        ...wrongProviderAck, provider: "simulator", providerEventId: "correct-provider-ack",
        createdAt: new Date("2026-01-01T00:00:00Z")
      }
    });
    await testApp.prisma.externalTransferEvent.createMany({
      data: Array.from({ length: 51 }, (_, i) => ({
        transferRequestId: pending.id, eventType: "SUBMITTED", provider: "simulator",
        providerEventId: `evidence-submission-${i}`, payload: {}, createdAt: new Date("2026-01-02T00:00:00Z")
      }))
    });
    const response = await evidence(pending.id).set("Authorization", opsAuthorization);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      decisionCode: "WAIT_FOR_PROVIDER", providerAcknowledgementEventId: acknowledgement.id,
      truncated: { providerEvents: true, journal: false, audit: false }
    });
    const events = response.body.data.providerEvents as Array<{ id: string; createdAt: string }>;
    expect(events).toHaveLength(50);
    expect(events.map((event) => event.id)).not.toContain(acknowledgement.id);
    expect(events).toEqual([...events].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
    ));
  });
});
