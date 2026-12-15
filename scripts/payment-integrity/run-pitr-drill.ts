import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { syntheticRailResultSchema } from "../../src/modules/payment-dispatch/synthetic-rail.protocol";
import { issueAccessToken } from "../../tests/support/auth";
import { seedDemoData } from "../../tests/support/fixtures";
import { phase8Close, phase8Evidence, phase8Http, phase8Id, phase8Inventory, phase8Send } from "./phase8-api";
import { phase8Runtime } from "./phase8-runtime";
import { until } from "./process-harness";
import { railRequest } from "./rail-evidence";
import { assertTransferJournals, transferAmount } from "./transfer-oracle";

const now = () => new Date().toISOString();
const targetName = "payment_verified";
const transferState = async (prisma: PrismaClient, id: string) =>
  prisma.paymentDispatch.findUniqueOrThrow({ where: { intentId_kind: { intentId: id, kind: "TRANSFER" } } });

async function waitSettled(prisma: PrismaClient, ids: string[]) {
  await until(() => prisma.transferRequest.count({ where: { id: { in: ids }, status: "SETTLED" } }),
    (count) => ids.length === count, 25_000, "all transfers settled");
}

async function assertMoney(prisma: PrismaClient, id: string, accountId: string) {
  const entries = await prisma.journalEntry.findMany({
    where: { transferRequestId: id },
    include: { postings: { include: { ledgerAccount: { select: { accountId: true, category: true } } } } }
  });
  assertTransferJournals(entries, accountId, "settled");
}

async function run(output: string) {
  assert.match(basename(output), /^pitr-[a-zA-Z0-9-]+$/);
  assert.equal(basename(dirname(output)), "phase8");
  const runtime = phase8Runtime(output);
  let primaryPrisma: PrismaClient | undefined;
  let restoredPrisma: PrismaClient | undefined;
  try {
    const primary = await runtime.postgres.initialize();
    runtime.log("primary-ready", { postgres: primary.sql("SHOW server_version") });
    runtime.migrate(primary.url);
    const prisma = new PrismaClient({ datasourceUrl: primary.url });
    primaryPrisma = prisma;
    const fixture = await seedDemoData(prisma);
    const accountId = fixture.checkingAccountId;
    const balanceAt = async (database: PrismaClient) => (await database.balanceProjection.findUniqueOrThrow({
      where: { accountId }, select: { currentMinor: true }
    })).currentMinor;
    const initialBalance = await balanceAt(prisma);
    const [customer, ops] = await Promise.all([
      issueAccessToken(prisma, { actorId: fixture.customerId, actorType: "CUSTOMER", roles: ["CUSTOMER"] }),
      issueAccessToken(prisma, { actorId: randomUUID(), actorType: "OPS", roles: ["OPS"], audience: "ops-api" })
    ]);
    const rail = await runtime.rail();
    const evidence = async (reference: string) =>
      phase8Evidence.parse(await railRequest(rail, runtime.railToken, "/evidence/" + encodeURIComponent(reference)));
    const send = (origin: string, key: string) => phase8Send(origin, customer, accountId, "synthetic", key);
    const active = await runtime.app("primary-active", primary.url, rail);
    primary.backup();
    runtime.log("physical-base-backup", { method: "pg_basebackup -Fp -Xs" });

    const cleanStart = now();
    const matched = await send(active.origin, "pitr-matched");
    await waitSettled(prisma, [matched.id]);
    const cleanCutoff = now();
    const clean = await phase8Close(active.origin, ops, rail, runtime.railToken, {
      startAt: cleanStart, cutoffAt: cleanCutoff
    }, { complete: true });
    assert.equal(clean.closed.status, "CLOSED_CLEAR");
    assert.deepEqual(clean.rows.map((row) => row.reference), [matched.reference]);

    const mismatch = await send(active.origin, "pitr-mismatch");
    await waitSettled(prisma, [mismatch.id]);
    const mismatchCutoff = now();
    const partial = await phase8Close(active.origin, ops, rail, runtime.railToken, {
      startAt: cleanCutoff, cutoffAt: mismatchCutoff
    }, { complete: false, alterGross: true });
    assert.equal(partial.closed.status, "INCOMPLETE");
    assert.equal(partial.closed.coverage, false);
    assert.deepEqual(partial.rows.map((row) => row.reference), [mismatch.reference]);
    assert.equal(await prisma.settlementExceptionCase.count({ where: { periodId: partial.period.id, code: "AMOUNT_MISMATCH" } }), 1);

    const merchantStart = now();
    const capture = await phase8Http(active.origin)("/merchant-payments", z.object({ command: phase8Id }), {
      bearer: customer, key: "pitr-capture", body: { currency: "VND", amountMinor: "100000" }, status: 202
    });
    await until(() => prisma.merchantPaymentCommand.findUniqueOrThrow({ where: { id: capture.command.id } }),
      (command) => command.status === "SETTLED", 25_000, "merchant capture settled");
    const merchant = await phase8Close(active.origin, ops, rail, runtime.railToken, {
      startAt: merchantStart, cutoffAt: now()
    }, { complete: true, kind: "MERCHANT_CAPTURE" });
    assert.equal(merchant.closed.status, "CLOSED_CLEAR");
    assert.equal(await prisma.merchantSettlementReceipt.count(), 1);
    await runtime.stop(active.process);

    const frozen = await runtime.app("primary-paused", primary.url, rail, { pauseDispatch: true });
    const ahead = await send(frozen.origin, "pitr-ahead");
    const backlog = [];
    for (let item = 1; item <= 4; item++) backlog.push(await send(frozen.origin, "pitr-backlog-" + item));
    await runtime.stop(frozen.process);
    const targetInventory = await phase8Inventory(prisma);
    const targetBalance = initialBalance - BigInt(3 + backlog.length) * transferAmount;
    assert.equal(await balanceAt(prisma), targetBalance);
    for (const { id } of [ahead, ...backlog]) {
      const dispatch = await transferState(prisma, id);
      assert.equal(dispatch.status, "READY");
      assert.equal(dispatch.firstSendAt, null);
    }
    const lsn = primary.sql(`SELECT pg_create_restore_point('${targetName}')::text`);
    assert.match(lsn, /^[0-9A-F]+\/[0-9A-F]+$/);
    const wal = primary.sql(`SELECT pg_walfile_name('${lsn}'::pg_lsn)`);
    assert.match(wal, /^[0-9A-F]{24}$/);
    const targetTime = Date.now();
    runtime.save("target-inventory", targetInventory);
    runtime.log("named-recovery-target", { targetName, lsn, wal });
    primary.sql("SELECT pg_switch_wal()");
    await until(() => Promise.resolve(existsSync(join(output, "wal-archive", wal))), Boolean, 30_000, "target WAL archived");

    const suffixWriter = await runtime.app("primary-suffix-writer", primary.url, rail, { pauseDispatch: true });
    const orphan = await send(suffixWriter.origin, "pitr-orphan");
    // Hold fixture backlog on the primary suffix so the post-recovery drain can prove fresh sends.
    assert.equal((await prisma.paymentDispatch.updateMany({
      where: { intentId: { in: backlog.map(({ id }) => id) } }, data: { nextActionAt: new Date(Date.now() + 3_600_000) }
    })).count, backlog.length);
    await runtime.stop(suffixWriter.process);
    const suffixSender = await runtime.app("primary-suffix-sender", primary.url, rail, { pauseInbox: true });
    await suffixSender.process.wait("inbox");
    const terminalEvents = await Promise.all([ahead, orphan].map(async ({ reference }) => {
      const observed = await until(() => evidence(reference), (counts) => counts.acceptanceCount === 1, 25_000, reference);
      assert.deepEqual(observed, { attemptCount: 1, acceptanceCount: 1 });
      const event = syntheticRailResultSchema.parse(await railRequest(rail, runtime.railToken, "/commands/" + reference));
      assert.equal(event.status, "SETTLED");
      assert.equal(event.amountMinor, "4000");
      return event;
    }));
    assert.equal(await prisma.journalEntry.count({
      where: { transferRequestId: { in: [ahead.id, orphan.id] }, sourceOperationType: "INTERBANK_TRANSFER_SETTLED" }
    }), 0);
    const suffixCutoff = now();
    runtime.save("provider-ahead-suffix", terminalEvents);
    const incident = Date.now();
    await runtime.stop(suffixSender.process);
    await prisma.$disconnect();
    primaryPrisma = undefined;
    runtime.postgres.stopPrimary();

    const restored = await runtime.postgres.recover(targetName);
    await until(() => Promise.resolve(restored.sql("SELECT pg_is_in_recovery()")), (value) => value === "f", 30_000, "promoted recovery");
    const databaseRtoMs = Date.now() - incident;
    const recovered = new PrismaClient({ datasourceUrl: restored.url });
    restoredPrisma = recovered;
    const recoveredInventory = await phase8Inventory(recovered);
    runtime.save("recovered-inventory", recoveredInventory);
    assert.deepEqual(recoveredInventory, targetInventory);
    assert.equal(await recovered.transferRequest.count({ where: { id: orphan.id } }), 0);
    assert.equal((await transferState(recovered, ahead.id)).firstSendAt, null);
    const verifier = await runtime.app("recovered-paused", restored.url, rail, { pauseDispatch: true });
    const [event] = terminalEvents;
    assert(event && event.reference === ahead.reference);
    for (let replay = 0; replay < 2; replay++) {
      const signature = createHmac("sha256", runtime.callbackSecret).update(JSON.stringify(event)).digest("hex");
      await phase8Http(verifier.origin)("/integrations/external-rails/synthetic/events", z.unknown(), {
        body: event, headers: { "X-Rail-Signature": signature }, status: 202
      });
    }
    await waitSettled(recovered, [ahead.id]);
    await assertMoney(recovered, ahead.id, accountId);
    assert.equal(await balanceAt(recovered), targetBalance);
    const suffix = await phase8Close(verifier.origin, ops, rail, runtime.railToken, {
      startAt: mismatchCutoff, cutoffAt: suffixCutoff
    }, { complete: true });
    assert.deepEqual(suffix.rows.map((row) => row.reference).sort(), [ahead.reference, orphan.reference].sort());
    assert.equal(suffix.closed.status, "INCOMPLETE");
    assert.equal(suffix.closed.coverage, true);
    const held = await recovered.settlementExceptionCase.findFirstOrThrow({
      where: { periodId: suffix.period.id, code: "MISSING_LEDGER" }, include: { decision: true }
    });
    assert.equal(held.exposureMinor, 4_000n);
    assert.equal(await recovered.transferRequest.count({ where: { id: orphan.id } }), 0);
    for (const { id, reference } of backlog) {
      assert.equal((await transferState(recovered, id)).firstSendAt, null);
      assert.deepEqual(await evidence(reference), { attemptCount: 0, acceptanceCount: 0 });
    }
    const reconciledRtoMs = Date.now() - incident;
    await runtime.stop(verifier.process);
    const drainStart = Date.now();
    const resumed = await runtime.app("recovered-active", restored.url, rail);
    const [incoming, drainMs] = await Promise.all([
      Promise.all(Array.from({ length: 4 }, (_, index) => send(resumed.origin, "pitr-concurrent-" + index))),
      waitSettled(recovered, backlog.map(({ id }) => id)).then(() => Date.now() - drainStart)
    ]);
    await waitSettled(recovered, incoming.map(({ id }) => id));
    const totalRecoveryMs = Date.now() - drainStart;
    for (const { id } of [...backlog, ...incoming]) await assertMoney(recovered, id, accountId);
    assert.equal(await balanceAt(recovered), targetBalance - BigInt(incoming.length) * transferAmount);
    const providerCounts = [];
    for (const { reference } of [matched, mismatch, ahead, orphan, ...backlog, ...incoming]) {
      const counts = await evidence(reference);
      assert.deepEqual(counts, { attemptCount: 1, acceptanceCount: 1 });
      providerCounts.push({ reference, ...counts });
    }
    const summary = {
      restore: { targetName, lsn, wal, inventoryTables: Object.keys(targetInventory).length, exactMatch: true },
      controls: { clean, partial, merchant, suffix, held, replayedAheadObservations: 2, orphanCasesOpened: 1 },
      metrics: { rpoWallClockMs: incident - targetTime, absentPostTargetTransferRows: 1, databaseRtoMs, reconciledRtoMs,
        backlogRows: backlog.length, concurrentArrivals: incoming.length, drainMs, totalRecoveryMs },
      providerCounts
    };
    runtime.save("summary", summary);
    runtime.log("verified", summary.metrics);
    console.log(JSON.stringify(summary.metrics));
  } finally {
    try { await Promise.all([primaryPrisma?.$disconnect(), restoredPrisma?.$disconnect()]); }
    finally { await runtime.close(); }
  }
}

const output = process.argv[2];
if (!output) throw new Error("Provide a fresh phase8/pitr-<name> destination.");
void run(resolve(output)).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
