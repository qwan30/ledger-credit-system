/* eslint-disable @typescript-eslint/no-unsafe-member-access */

import { expect, it, vi } from "vitest";

import { JobsService } from "@/common/jobs/jobs.service";
import { ExternalRailSimulatorService } from "@/modules/transfers/external-rail-simulator.service";

import { bearerToken, issueAccessToken } from "../support/auth";
import { createTestApp, type TestApp } from "../support/create-test-app";
import { truncateApplicationTables } from "../support/db";
import { seedDemoData } from "../support/fixtures";
import { waitFor } from "../support/wait";

it("reconciles an aged historical transfer through pg-boss after an application restart", async () => {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  const options = databaseUrl.searchParams.get("options") ?? "";
  databaseUrl.searchParams.set("options", `${options} -c timezone=Asia/Bangkok`.trim());
  vi.stubEnv("DATABASE_URL", databaseUrl.toString());
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("EXTERNAL_RAIL_RECONCILIATION_MIN_AGE_SECONDS", "300");
  let running: TestApp | undefined;
  try {
    running = await createTestApp();
    const originalApp = running;
    await truncateApplicationTables(originalApp.prisma);
    const seeded = await seedDemoData(originalApp.prisma);
    const customer = bearerToken(await issueAccessToken(originalApp.prisma, {
      actorId: seeded.customerId, actorType: "CUSTOMER", roles: ["CUSTOMER"]
    }));
    const simulator = originalApp.app.get(ExternalRailSimulatorService);
    const submitTransfer = simulator.submitTransfer.bind(simulator);
    const dropTerminal = vi.spyOn(simulator, "submitTransfer").mockImplementation(async (transfer) =>
      (await submitTransfer(transfer)).filter((event) =>
        transfer.destinationExternalAccountNumber !== "12345698" && event.eventType === "ACKNOWLEDGED")
    );

    const createPendingTransfer = async (key: string, accountNumber = "12345699"): Promise<string> => {
      const response = await originalApp.request.post("/api/v1/transfers")
        .set("Authorization", customer)
        .set("Idempotency-Key", key)
        .send({
          sourceAccountId: seeded.checkingAccountId,
          destination: { type: "EXTERNAL_BANK", provider: "simulator", bankCode: "BANK01",
            accountNumber, accountName: "Integration Beneficiary" },
          amount: { currency: "USD", minorUnits: 4_000 }
        });
      expect(response.status).toBe(202);
      return response.body.data.transferRequestId as string;
    };
    const agedId = await createPendingTransfer("aged-pending-for-pg-boss");
    const freshId = await createPendingTransfer("fresh-pending-for-pg-boss");
    const unacknowledgedId = await createPendingTransfer("unacknowledged-pending-for-pg-boss", "12345698");
    await waitFor(
      async () => ({
        acknowledgements: await originalApp.prisma.externalTransferEvent.count({
          where: { transferRequestId: { in: [agedId, freshId] }, eventType: "ACKNOWLEDGED" }
        }),
        submissions: dropTerminal.mock.calls.length
      }),
      ({ acknowledgements, submissions }) => acknowledgements === 2 && submissions === 3, 10_000
    );
    dropTerminal.mockRestore();
    await originalApp.close();
    running = undefined;

    running = await createTestApp();
    const restartedApp = running;
    // Retain the provider and ledger evidence but model rows written by the earlier binary.
    await restartedApp.prisma.$transaction(async (tx) => {
      const ids = [agedId, freshId, unacknowledgedId];
      await tx.paymentDispatchAttempt.deleteMany({ where: { dispatch: { intentId: { in: ids } } } });
      await tx.paymentDispatch.deleteMany({ where: { intentId: { in: ids } } });
      await tx.transferRequest.updateMany({ where: { id: { in: ids } }, data: { dispatchRequired: false } });
    });
    const [session] = await restartedApp.prisma.$queryRaw<Array<{ timezone: string }>>`
      SELECT current_setting('TimeZone') AS timezone
    `;
    expect(session?.timezone).toBe("Asia/Bangkok");
    const schedules = await restartedApp.prisma.$queryRaw<Array<{ name: string }>>`
      SELECT name FROM pgboss.schedule WHERE name = 'external-transfer.reconcile-pending'
    `;
    expect(schedules).toHaveLength(1);
    const restartedSimulator = restartedApp.app.get(ExternalRailSimulatorService);
    const reconcileWithProvider = restartedSimulator.reconcileTransfer.bind(restartedSimulator);
    const providerLookup = vi.spyOn(restartedSimulator, "reconcileTransfer").mockResolvedValueOnce(null);
    const publish = () => restartedApp.app.get(JobsService).publish("external-transfer.reconcile-pending", {});
    const firstAttemptStart = Date.now();
    await restartedApp.prisma.transferRequest.updateMany({
      where: { id: { in: [agedId, unacknowledgedId] } },
      data: { createdAt: new Date(firstAttemptStart - 10 * 60_000) }
    });
    expect(await publish()).toEqual(expect.any(String));
    await waitFor(() => Promise.resolve(providerLookup.mock.calls.length), (count) => count >= 1, 10_000);
    const readTransfer = (id: string) => restartedApp.prisma.transferRequest.findUniqueOrThrow({ where: { id } });
    const firstAttempt = await readTransfer(agedId);
    expect(firstAttempt.status).toBe("PENDING_EXTERNAL");
    expect(firstAttempt.lastExternalReconciliationAttemptAt?.getTime()).toBeGreaterThanOrEqual(firstAttemptStart);
    expect(firstAttempt.lastExternalReconciliationAttemptAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await readTransfer(freshId)).lastExternalReconciliationAttemptAt).toBeNull();
    expect((await readTransfer(unacknowledgedId)).lastExternalReconciliationAttemptAt).toBeNull();
    const cooldownScanId = await publish();
    expect(cooldownScanId).toEqual(expect.any(String));
    await waitFor(async () => {
      const [job] = await restartedApp.prisma.$queryRaw<Array<{ state: string }>>`
        SELECT state::text FROM pgboss.job WHERE id = ${cooldownScanId}::uuid
      `;
      return job?.state;
    }, (state) => state === "completed", 10_000);
    expect(providerLookup).toHaveBeenCalledTimes(1);
    await restartedApp.prisma.externalTransferEvent.create({
      data: {
        transferRequestId: unacknowledgedId,
        provider: "mock-bank",
        providerEventId: "legacy-unrelated-acknowledgement",
        eventType: "ACKNOWLEDGED",
        payload: {}
      }
    });

    let releaseLookup: () => void = () => undefined;
    const providerGate = new Promise<void>((resolve) => { releaseLookup = resolve; });
    providerLookup.mockImplementationOnce(async (transfer) => {
      await providerGate;
      return reconcileWithProvider(transfer);
    });
    try {
      await restartedApp.prisma.transferRequest.update({
        where: { id: agedId },
        data: { lastExternalReconciliationAttemptAt: new Date(Date.now() - 10 * 60_000) }
      });
      expect(await publish()).toEqual(expect.any(String));
      await waitFor(() => Promise.resolve(providerLookup.mock.calls.length), (count) => count === 2, 10_000);
      const callback = await restartedApp.request
        .post("/api/v1/integrations/external-rails/simulator/events")
        .set("X-External-Rail-Secret", process.env.EXTERNAL_RAIL_CALLBACK_SECRET ?? "callback-secret")
        .send({ transferRequestId: agedId, providerEventId: "failure-while-worker-checks", status: "FAILED" });
      expect(callback.status).toBe(202);
      expect(callback.body.data.status).toBe("COMPENSATED");
    } finally {
      releaseLookup();
    }
    await waitFor(() => readTransfer(agedId), (transfer) => transfer.status === "COMPENSATED", 10_000);
    await waitFor(() => restartedApp.prisma.auditEvent.count({
      where: { resourceId: agedId, actorId: "external-rail-reconciliation", actionType: "transfer.reconciled" }
    }), (count) => count === 2, 10_000);
    expect((await readTransfer(freshId)).status).toBe("PENDING_EXTERNAL");
    expect(await readTransfer(unacknowledgedId)).toMatchObject({
      status: "PENDING_EXTERNAL", lastExternalReconciliationAttemptAt: null
    });
    expect(providerLookup).toHaveBeenCalledTimes(2);
    providerLookup.mockRestore();

    const journals = await restartedApp.prisma.journalEntry.findMany({ where: { transferRequestId: agedId } });
    expect(journals.map((journal) => journal.sourceOperationType).sort()).toEqual([
      "INTERBANK_TRANSFER_COMPENSATION", "INTERBANK_TRANSFER_INITIATED"
    ]);
    const balance = await restartedApp.request.get(`/api/v1/accounts/${seeded.checkingAccountId}/balance`)
      .set("Authorization", customer);
    expect(balance.status).toBe(200);
    expect(balance.body.data.amount.minorUnits).toBe(242_000);
    expect(await restartedApp.prisma.externalTransferEvent.count({
      where: { transferRequestId: agedId, eventType: "FAILED" }
    })).toBe(2);
  } finally {
    if (running) await running.close();
    vi.unstubAllEnvs();
  }
}, 40_000);
