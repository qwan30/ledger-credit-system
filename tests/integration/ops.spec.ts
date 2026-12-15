/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp, type TestApp } from "../support/create-test-app";
import { bearerToken, issueAccessToken } from "../support/auth";
import { truncateApplicationTables } from "../support/db";
import { seedDemoData, type SeededDemoData } from "../support/fixtures";

describe("ops endpoints", () => {
  let testApp: TestApp;
  let seeded: SeededDemoData;
  let customerAuthorization: string;
  let opsAuthorization: string;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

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

  it("allows ops users to redrive pending external transfers and inspect external events", async () => {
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

    const redrive = await testApp.request
      .post(`/api/v1/ops/transfers/${pendingTransfer.id}/redrive`)
      .set("Authorization", opsAuthorization);

    expect(redrive.status).toBe(202);

    const events = await testApp.request
      .get(`/api/v1/ops/transfers/${pendingTransfer.id}/external-events`)
      .set("Authorization", opsAuthorization);

    expect(events.status).toBe(200);
    expect(events.body.data.length).toBeGreaterThan(0);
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
