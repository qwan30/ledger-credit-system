import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { basename, dirname, join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { issueAccessToken } from "../../tests/support/auth";
import { seedDemoData } from "../../tests/support/fixtures";
import { phase8Http, phase8Send } from "./phase8-api";
import { phase8Runtime } from "./phase8-runtime";
import { until } from "./process-harness";
import { queryTransfer, railRequest } from "./rail-evidence";
import { assertLedger, assertProvider, readEvidence } from "./transfer-oracle";

const transferView = z.object({ transferRequestId: z.string().uuid(), status: z.string() });
const legacySubmit = "external-transfer.submit";

async function rollbackIngress(origin: string) {
  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(503, { "Content-Type": "application/json" }).end(JSON.stringify({ writesQuiesced: true }));
      return;
    }
    const path = request.url ?? "";
    if (!/^\/api\/v1\/transfers\/[0-9a-f-]{36}$/i.test(path)) {
      response.writeHead(404).end();
      return;
    }
    void fetch(origin + path, { headers: { authorization: request.headers.authorization ?? "" } })
      .then(async (upstream) => response.writeHead(upstream.status, { "Content-Type": "application/json" }).end(await upstream.text()))
      .catch(() => response.writeHead(502).end());
  });
  try {
    await new Promise<void>((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert(address && typeof address !== "string");
    return { origin: "http://127.0.0.1:" + address.port, close: () => {
      server.close();
      server.closeAllConnections();
    } };
  } catch (error) {
    server.close();
    throw error;
  }
}

async function run(output: string) {
  assert.match(basename(output), /^cutover-[a-zA-Z0-9-]+$/);
  assert.equal(basename(dirname(output)), "phase8");
  const baseline = resolve(z.string().min(1).parse(process.env.INTEGRITY_BASELINE_RUNTIME));
  const runtime = phase8Runtime(output);
  let prisma: PrismaClient | undefined;
  try {
    const cluster = await runtime.postgres.initialize();
    runtime.migrate(cluster.url, baseline);
    const db = new PrismaClient({ datasourceUrl: cluster.url });
    prisma = db;
    const fixture = await seedDemoData(db);
    const account = fixture.checkingAccountId;
    const initialBalance = (await db.balanceProjection.findUniqueOrThrow({ where: { accountId: account } })).currentMinor;
    const [customer, ops] = await Promise.all([
      issueAccessToken(db, { actorId: fixture.customerId, actorType: "CUSTOMER", roles: ["CUSTOMER"] }),
      issueAccessToken(db, { actorId: randomUUID(), actorType: "OPS", roles: ["OPS"], audience: "ops-api" })
    ]);
    const rail = await runtime.rail();
    const inspect = (id: string, reference: string) => readEvidence(db, id, account, rail, runtime.railToken, reference);
    const redrive = (origin: string, id: string, key: string) =>
      phase8Http(origin)(`/ops/transfers/${id}/redrive`, z.unknown(), { bearer: ops, body: {}, key, status: 202 });

    const barrierKey = "cutover-before-publish";
    const oldBarrier = await runtime.app("legacy-create", cluster.url, rail, { baseline, barrier: barrierKey });
    const initial = phase8Send(oldBarrier.origin, customer, account, "simulator", barrierKey).then(
      () => "response", () => "disconnected"
    );
    const { id } = await oldBarrier.process.wait("barrier");
    const reference = "simulator_" + id;
    const committed = await inspect(id, reference);
    assertLedger(committed, account, initialBalance, "initiated");
    assert.deepEqual(committed.events.map((event) => event.eventType), ["SUBMITTED"]);
    assert.deepEqual(committed.jobs, []);
    assertProvider(committed, reference, 0);
    await runtime.stop(oldBarrier.process);
    assert.equal(await initial, "disconnected");

    const oldSender = await runtime.app("legacy-sender", cluster.url, rail, { baseline });
    runtime.migrate(cluster.url);
    const classify = () => execFileSync(process.execPath, ["--import", "tsx", join(runtime.root, "scripts/payment-integrity/classify-pending.ts")], {
      cwd: runtime.root, env: { ...process.env, DATABASE_URL: cluster.url, TSX_DISABLE_CACHE: "1" }, encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"], timeout: 30_000, windowsHide: true
    }).trim().split("\n").map((line) => z.object({
      intentId: z.string().uuid(), reference: z.string(), decision: z.string(), acknowledgement: z.boolean()
    }).parse(JSON.parse(line)));
    const pending = classify();
    assert.deepEqual(pending, [{ intentId: id, reference, decision: "HISTORICAL_RECEIPT_UNCERTAIN", acknowledgement: false }]);
    await railRequest(rail, runtime.railToken, "/controls/" + reference, { pauseAfterAccept: true, deduplicate: false });
    await redrive(oldSender.origin, id, "legacy-attempt");
    const inFlight = await until(() => inspect(id, reference),
      (snapshot) => snapshot.provider.acceptanceCount === 1 && snapshot.jobs.some((job) => job.state === "active"),
      25_000, "legacy job with accepted provider command and missing acknowledgement");
    assert.deepEqual(inFlight.events.map((event) => event.eventType), ["SUBMITTED"]);
    assert.deepEqual(inFlight.dispatch, []);
    assertProvider(inFlight, reference, 1);
    const activeJob = inFlight.jobs.find((job) => job.name === legacySubmit && job.state === "active");
    assert(activeJob);
    runtime.log("ingress-quiesced", { liveLegacyJob: activeJob, historical: pending[0] });
    await runtime.stop(oldSender.process);
    await railRequest(rail, runtime.railToken, "/controls/" + reference, { pauseAfterAccept: false });
    // Fence the owned fixture job before any rollback process can consume the legacy queue.
    const jobId = z.string().uuid().parse(activeJob.id);
    assert.equal(cluster.sql(`UPDATE pgboss.job SET state = 'cancelled', completed_on = now()
      WHERE name = '${legacySubmit}' AND id = '${jobId}' AND state = 'active' RETURNING state`), "cancelled");
    assert.equal(await queryTransfer(rail, runtime.railToken, reference), "SETTLED");
    const paused = await runtime.app("candidate-paused", cluster.url, rail, { pauseDispatch: true });
    await redrive(paused.origin, id, "candidate-historical-query-only");
    const classified = await inspect(id, reference);
    assert.deepEqual(classified.dispatch, [{ status: "UNKNOWN", reference, firstSendAt: null }]);
    assert.deepEqual(classified.events.map((event) => event.eventType), ["SUBMITTED"]);
    assertLedger(classified, account, initialBalance, "initiated");
    await runtime.stop(paused.process);

    const cutover = await runtime.app("candidate-writer", cluster.url, rail);
    const first = await phase8Send(cutover.origin, customer, account, "synthetic", "first-candidate-writer");
    const firstFinal = await until(() => inspect(first.id, first.reference),
      (value) => value.transfer?.status === "SETTLED", 25_000, "first candidate transfer");
    assertLedger(firstFinal, account, initialBalance - 4_000n, "settled");
    assertProvider(firstFinal, first.reference, 1);
    assert.equal(firstFinal.provider.attemptCount, 1);
    assert.deepEqual(firstFinal.jobs, []);
    await runtime.stop(cutover.process);

    const rollbackPrep = await runtime.app("candidate-queue-before-rollback", cluster.url, rail, { pauseDispatch: true });
    const queued = await phase8Send(rollbackPrep.origin, customer, account, "synthetic", "retain-outbox-on-rollback");
    const queuedBefore = await inspect(queued.id, queued.reference);
    assert.deepEqual(queuedBefore.dispatch, [{ status: "READY", reference: queued.reference, firstSendAt: null }]);
    assertProvider(queuedBefore, queued.reference, 0);
    await runtime.stop(rollbackPrep.process);
    const rollback = await runtime.app("legacy-read-rollback", cluster.url, rail, { baseline });
    const ingress = await rollbackIngress(rollback.origin);
    try {
      const viewed = await phase8Http(ingress.origin)(`/transfers/${queued.id}`, transferView, { bearer: customer });
      assert.deepEqual(viewed, { transferRequestId: queued.id, status: "PENDING_EXTERNAL" });
      const blocked = await fetch(new URL("/api/v1/transfers", ingress.origin), { method: "POST" });
      assert.equal(blocked.status, 503);
      const queuedDuringRollback = await inspect(queued.id, queued.reference);
      assert.deepEqual(queuedDuringRollback.dispatch, queuedBefore.dispatch);
      assert.deepEqual(queuedDuringRollback.journals, queuedBefore.journals);
      assertProvider(queuedDuringRollback, queued.reference, 0);
      assert.deepEqual(queuedDuringRollback.jobs, []);
      runtime.log("rollback-fence-verified", { blockedWriteStatus: blocked.status, viewed, outbox: queuedDuringRollback.dispatch });
    } finally {
      ingress.close();
    }
    await runtime.stop(rollback.process);
    const resumed = await runtime.app("candidate-resumed", cluster.url, rail);
    const queuedFinal = await until(() => inspect(queued.id, queued.reference),
      (value) => value.transfer?.status === "SETTLED", 25_000, "retained outbox consumed after rollback");
    assertLedger(queuedFinal, account, initialBalance - 8_000n, "settled");
    assertProvider(queuedFinal, queued.reference, 1);
    assert.equal(queuedFinal.provider.attemptCount, 1);
    assert.deepEqual(queuedFinal.jobs, []);
    const historical = await inspect(id, reference);
    assert.deepEqual(historical.events.map((event) => event.eventType), ["SUBMITTED"]);
    assert.equal(historical.dispatch[0]?.firstSendAt, null);
    assert(historical.dispatch[0]?.status === "UNKNOWN" || historical.dispatch[0]?.status === "REVIEW");
    assertProvider(historical, reference, 1);
    assert.equal(historical.provider.attemptCount, 1);
    assert.equal(historical.transfer?.status, "PENDING_EXTERNAL");
    assert.equal(historical.journals.length, 1);
    const oldJob = historical.jobs.find((job) => job.id === activeJob.id);
    assert.equal(oldJob?.state, "cancelled");
    await runtime.stop(resumed.process);
    runtime.save("summary", { pending, inFlight, historical, firstFinal, queuedBefore, queuedFinal, ownership: "exclusive" });
    runtime.log("verified", { historicalId: id, candidateId: first.id, resumedId: queued.id });
    console.log("Cutover and read rollback preserved sender ownership and outbox work.");
  } finally {
    try { await prisma?.$disconnect(); }
    finally { await runtime.close(); }
  }
}

const output = process.argv[2];
if (!output) throw new Error("Provide a fresh phase8/cutover-<name> destination.");
void run(resolve(output)).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
