import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { issueAccessToken } from "../../tests/support/auth";
import { seedDemoData } from "../../tests/support/fixtures";
import { startApp, until } from "./process-harness";
import { closeRecoveredTransfer } from "./close-recovered-transfer";
import { railRequest } from "./rail-evidence";
import { assertLedger, assertProvider, readEvidence, reconQueue, transferAmount } from "./transfer-oracle";

const optionsSchema = z.object({
  variant: z.enum(["A", "B"]),
  scenario: z.enum(["after-commit-retry", "after-commit-silent", "before-commit", "ops-redrive",
    "lost-ack-dedup", "lost-ack-no-dedup", "lost-ack-no-dedup-review", "after-claim-before-admission", "after-inbox-before-apply"]),
  observationMs: z.coerce.number().int().min(1_000).max(180_000).default(75_000),
  baselineRuntime: z.string().min(1).optional(),
  source: z.string().min(1).optional(),
  output: z.string().min(1)
});
const acceptedSchema = z.object({
  data: z.object({ transferRequestId: z.string().uuid(), status: z.literal("PENDING_EXTERNAL") })
});
const hash = (input: string | Buffer) => createHash("sha256").update(input).digest("hex");
const stringify = (input: unknown) => JSON.stringify(input, (_, value: unknown) =>
  typeof value === "bigint" ? value.toString() : value);

function sourceFingerprint(cwd: string) {
  const git = (...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { maxBuffer: 10 * 1024 * 1024 });
  const files = git("ls-files", "--others", "--exclude-standard", "-z", "--", "src", "prisma").toString()
    .split("\0").filter(Boolean).sort();
  return {
    revision: git("rev-parse", "HEAD").toString().trim(),
    trackedPatchSha256: hash(git("diff", "--binary", "HEAD")),
    untrackedProductFiles: files.map((file) => ({ file, sha256: hash(readFileSync(join(cwd, file))) })),
    packageLockSha256: hash(readFileSync(join(cwd, "package-lock.json")))
  };
}

async function main(): Promise<void> {
  const options = optionsSchema.parse({
    variant: process.argv[2], scenario: process.argv[3], output: process.argv[4],
    observationMs: process.env.INTEGRITY_OBSERVATION_MS,
    baselineRuntime: process.env.INTEGRITY_BASELINE_RUNTIME, source: process.env.INTEGRITY_PRODUCT_SOURCE
  });
  const databaseUrl = new URL(z.string().url().parse(process.env.INTEGRITY_DATABASE_URL));
  assert.equal(databaseUrl.protocol, "postgresql:");
  assert.equal(databaseUrl.hostname, "127.0.0.1");
  assert.match(databaseUrl.pathname, /^\/integrity_[a-z0-9_]+$/, "Use a dedicated local fixture database");
  const runId = randomUUID();
  const root = process.cwd();
  const appDirectory = options.variant === "A" ? options.baselineRuntime : root;
  assert.ok(appDirectory, "Variant A requires INTEGRITY_BASELINE_RUNTIME");
  const output = resolve(options.output);
  mkdirSync(output, { recursive: true });
  const timeline = join(output, "timeline.jsonl");
  const log = (event: string, evidence: object) => {
    appendFileSync(timeline, stringify({ runId, at: new Date().toISOString(), event, ...evidence }) + "\n");
  };
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl.href });
  const railToken = randomBytes(24).toString("hex");
  let providerProcess = startApp(root, {
    ...process.env, RAIL_SIMULATOR_TOKEN: railToken, RAIL_SIMULATOR_STORE: join(output, `rail-${runId}.jsonl`),
    TSX_DISABLE_CACHE: "1"
  }, join(output, "rail.log"), "rail-child.ts");
  let app: ReturnType<typeof startApp> | undefined;
  try {
    const rail = await providerProcess.wait("ready");
    assert.ok((await fetch(new URL("/ready", rail.origin))).ok);
    const preCommit = options.scenario === "before-commit";
    const expectReview = options.scenario === "lost-ack-no-dedup-review";
    const lostAck = options.scenario === "lost-ack-dedup" || options.scenario === "lost-ack-no-dedup" || expectReview;
    const beforeAdmission = options.scenario === "after-claim-before-admission";
    const afterInbox = options.scenario === "after-inbox-before-apply";
    const workerFault = lostAck || beforeAdmission || afterInbox;
    if (workerFault) assert.equal(options.variant, "B", "Worker boundaries require dispatch outbox");
    const dedup = options.scenario !== "lost-ack-no-dedup" && !expectReview;
    const doRetry = options.scenario === "after-commit-retry";
    const ops = options.scenario === "ops-redrive";
    const provider = options.variant === "A" ? "simulator" : "synthetic";
    const key = `integrity-${runId}`;
    const childEnv = {
      ...process.env,
      INTEGRITY_VARIANT: options.variant,
      NODE_ENV: "production",
      TSX_DISABLE_CACHE: "1",
      DATABASE_URL: databaseUrl.href,
      JWT_SECRET: process.env.JWT_SECRET,
      EXTERNAL_RAIL_CALLBACK_SECRET: randomBytes(24).toString("hex"),
      EXTERNAL_RAIL_DEFAULT_PROVIDER: provider,
      EXTERNAL_RAIL_RECONCILIATION_MIN_AGE_SECONDS: "1",
      PAYMENT_RAIL_SIMULATOR_URL: rail.origin,
      PAYMENT_RAIL_SIMULATOR_TOKEN: railToken,
      PAYMENT_RAIL_SIMULATOR_CONTRACT: dedup ? "synthetic-dedup-24h-v1" : "synthetic-no-dedup-v1"
    };
    assert.ok(childEnv.JWT_SECRET);
    const [postgresVersion] = await prisma.$queryRaw<Array<{ server_version: string }>>`SHOW server_version`;
    const boss = JSON.parse(readFileSync(join(appDirectory, "node_modules/pg-boss/package.json"), "utf8")) as { version: string };
    log("start", {
      scenario: options.scenario, variant: options.variant, fixture: "synthetic", providerPid: providerProcess.pid,
      recoveryDeadlineMs: options.observationMs, node: process.version, postgres: postgresVersion?.server_version,
      pgBoss: boss.version, source: sourceFingerprint(options.source ?? appDirectory)
    });
    assert.equal(await prisma.transferRequest.count(), 0, "Run each scenario on a fresh, migrated fixture database");
    const fixture = await seedDemoData(prisma);
    const accountId = fixture.checkingAccountId;
    const [customer, operator, balance] = await Promise.all([
      issueAccessToken(prisma, { actorType: "CUSTOMER", actorId: fixture.customerId, roles: ["CUSTOMER"] }),
      issueAccessToken(prisma, { actorType: "OPS", actorId: `integrity-${runId}`, roles: ["OPS"], audience: "ops-api" }),
      prisma.balanceProjection.findUniqueOrThrow({ where: { accountId } })
    ]);
    const headers = { authorization: `Bearer ${customer}`, "idempotency-key": key,
      "content-type": "application/json", "x-correlation-id": runId };
    const body = {
      sourceAccountId: accountId,
      destination: { type: "EXTERNAL_BANK", provider, bankCode: "BANK01",
        accountNumber: "12345678", accountName: "Integrity Fixture" },
      amount: { currency: "USD", minorUnits: Number(transferAmount) }
    };
    const sendTransfer = (origin: string) => fetch(new URL("/api/v1/transfers", origin), {
      method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000)
    });
    const inspectReadiness = async (running: ReturnType<typeof startApp>) => {
      const ready = await running.wait("ready");
      assert.ok((await fetch(new URL("/api/v1/health/ready", ready.origin))).ok);
      return ready.origin;
    };
    app = startApp(appDirectory, {
      ...childEnv, INTEGRITY_BARRIER_KEY: key,
      INTEGRITY_BARRIER_BOUNDARY: preCommit ? "before-commit" : "after-commit",
      INTEGRITY_PAUSE_DISPATCH: options.variant === "B" ? "1" : "0"
    }, join(output, "api.log"));
    const first = await inspectReadiness(app);
    const initial = sendTransfer(first).then(
      (response) => ({ status: response.status }), (error: unknown) => ({ error: String(error) })
    );
    const barrier = await app.wait("barrier");
    const id = barrier.id;
    const reference = `${provider}_${id}`;
    const inspect = () => readEvidence(prisma, id, accountId, rail.origin, railToken, reference);
    const parked = await inspect();
    log("barrier-confirmed", { pid: app.pid, ...barrier, reference, evidence: parked });
    assertLedger(parked, accountId, balance.currentMinor, preCommit ? "uncommitted" : "initiated");
    assertProvider(parked, reference, 0);
    assert.equal(parked.provider.attemptCount, 0);
    assert.equal(parked.jobs.length, 0, "Application must not have published before the barrier");
    if (!preCommit) {
      assert.equal(parked.transfer?.externalReference, reference);
      assert.deepEqual(parked.events.map((event) => event.eventType), ["SUBMITTED"]);
      if (options.variant === "B") {
        assert.deepEqual(parked.dispatch, [{ status: "READY", firstSendAt: null, reference }],
          "An initiated journal must have a durable, unsent dispatch job");
      }
    }
    if (lostAck || beforeAdmission) {
      await railRequest(rail.origin, railToken, `/controls/${encodeURIComponent(reference)}`, {
        deduplicate: dedup,
        ...(beforeAdmission ? { pauseBeforeAccept: true } : { pauseAfterAccept: true })
      });
    }
    const stopped = await app.kill();
    assert.equal(stopped.signal, "SIGKILL");
    const firstHttp = await initial;
    assert.ok("error" in firstHttp);
    log("process-killed", { pid: app.pid, id, ...stopped, firstHttp });

    app = startApp(appDirectory, { ...childEnv, INTEGRITY_PAUSE_INBOX: afterInbox ? "1" : "0" }, join(output, "api.log"));
    let second = await inspectReadiness(app);
    if (workerFault) {
      if (afterInbox) {
        const { observationId } = await app.wait("inbox");
        const receipt = await prisma.externalTransferEvent.findUniqueOrThrow({ where: { id: observationId } });
        assert.equal(receipt.transferRequestId, id);
        assert.equal(receipt.eventType, "SETTLED");
        assert.equal(receipt.processedAt, null);
        const beforeApplication = await inspect();
        assertLedger(beforeApplication, accountId, balance.currentMinor, "initiated");
        assertProvider(beforeApplication, reference, 1);
        log("inbox-commit-confirmed", { id, observationId, pid: app.pid, evidence: beforeApplication });
      }
      const sending = await until(inspect, (value) => value.dispatch[0]?.status === "SENDING" &&
        value.provider.attemptCount === 1 && value.provider.acceptanceCount === (beforeAdmission ? 0 : 1),
      options.observationMs, "durable send boundary and provider evidence");
      assert.equal(sending.events.some((entry) => entry.processedAt !== null), false);
      log("worker-boundary-confirmed", { id, pid: app.pid, reference, evidence: sending });
      const workerExit = await app.kill();
      assert.equal(workerExit.signal, "SIGKILL");
      log("worker-killed", { id, pid: app.pid, ...workerExit });
      if (beforeAdmission) {
        // Closing the provider process removes the parked, unaccepted HTTP request.
        await providerProcess.kill();
        const store = join(output, `rail-${runId}.jsonl`);
        providerProcess = startApp(root, {
          ...process.env, RAIL_SIMULATOR_TOKEN: railToken, RAIL_SIMULATOR_STORE: store,
          RAIL_SIMULATOR_PORT: new URL(rail.origin).port, TSX_DISABLE_CACHE: "1"
        }, join(output, "rail.log"), "rail-child.ts");
        assert.equal((await providerProcess.wait("ready")).origin, rail.origin);
      }
      if (lostAck || beforeAdmission) await railRequest(rail.origin, railToken, `/controls/${encodeURIComponent(reference)}`, {
        pauseBeforeAccept: false, pauseAfterAccept: false,
        ...(options.scenario === "lost-ack-dedup" ? {
          queryHiddenUntil: new Date(Date.now() + 45_000).toISOString()
          } : expectReview ? { queryHiddenUntil: new Date(Date.now() + options.observationMs + 30_000).toISOString() } : {})
      });
      app = startApp(appDirectory, childEnv, join(output, "api.log"));
      second = await inspectReadiness(app);
    }
    assert.ok((await fetch(new URL("/ready", rail.origin))).ok);
    const readinessAt = Date.now();
    const initialScans = new Set(parked.queueScans.map((job) => job.id));
    log("restart-ready", { id, pid: app.pid });
    if (doRetry) {
      const retry = await sendTransfer(second);
      const response = acceptedSchema.parse(await retry.json());
      assert.equal(retry.status, 202);
      assert.equal(response.data.transferRequestId, id);
      log("idempotent-http-retry", { id, status: retry.status, response });
    }
    if (ops) {
      const response = await fetch(new URL(`/api/v1/ops/transfers/${id}/redrive`, second), {
        method: "POST", headers: { authorization: `Bearer ${operator}`, "idempotency-key": `ops-${runId}` }
      });
      log("ops-redrive", { id, status: response.status, response: await response.json() as unknown });
      assert.equal(response.status, 202);
    }
    const expectedRecovery = !preCommit && !expectReview && (options.variant === "B" || ops);
    if (expectedRecovery) {
      await until(inspect, (value) => value.provider.acceptanceCount >= 1 && value.transfer?.status === "SETTLED",
        options.observationMs, "provider acceptance and settled business state");
    } else if (expectReview) {
      await until(inspect, (value) => value.dispatch[0]?.status === "REVIEW",
        options.observationMs, "no-dedup dispatch verification deadline");
    } else {
      await delay(options.observationMs);
    }
    const final = await inspect();
    log("observation-ended", { id, elapsedSinceHealthyMs: Date.now() - readinessAt, evidence: final });
    const expectedJournals = preCommit ? "uncommitted" : options.variant === "B" && expectedRecovery ? "settled" : "initiated";
    assertLedger(final, accountId, balance.currentMinor, expectedJournals);
    assertProvider(final, reference, expectedRecovery || expectReview ? 1 : 0);
    if (!expectedRecovery && !expectReview) assert.equal(final.provider.attemptCount, 0);
    if (options.variant === "A" && !expectedRecovery && options.observationMs >= 75_000) {
      assert.ok(final.queueScans.some((job) => !initialScans.has(job.id)), `No ${reconQueue} ran after restart`);
    }
    if (!preCommit) {
      assert.equal(final.transfer?.status, expectedRecovery ? "SETTLED" : "PENDING_EXTERNAL");
      assert.equal(final.events.some((event) =>
        event.processedAt && (event.eventType === "ACKNOWLEDGED" || event.eventType === "SETTLED")), expectedRecovery);
    }
    if ((lostAck && !dedup) || afterInbox) assert.equal(final.provider.attemptCount, 1);
    if (options.scenario === "lost-ack-dedup" || beforeAdmission) assert.equal(final.provider.attemptCount, 2);
    const acceptedAt = final.provider.acceptances[0]?.acceptedAt;
    const settlement = options.variant === "B" && acceptedAt && expectedRecovery
      ? await closeRecoveredTransfer({
          apiOrigin: second, operator, railOrigin: rail.origin, railToken, runId, reference, intentId: id,
          acceptedAt, amount: transferAmount.toString()
        })
      : null;
    if (settlement) log("period-closed", { id, ...settlement });
    if (expectReview) {
      const headers = { authorization: `Bearer ${operator}`, "content-type": "application/json", "idempotency-key": runId };
      const request = async <T>(path: string, schema: z.ZodType<T>, body?: object) => {
        const response = await fetch(new URL("/api/v1/ops/settlement" + path, second), {
          method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {})
        });
        assert.equal(response.status, 200);
        const result = z.object({ data: z.unknown() }).parse(await response.json());
        return schema.parse(result.data);
      };
      const reviews = await request("/dispatch-review", z.array(z.object({
        intentId: z.string(), reason: z.literal("VERIFICATION_DEADLINE_EXPIRED"), amountMinor: z.string()
      })));
      assert.deepEqual(reviews, [{ intentId: id, reason: "VERIFICATION_DEADLINE_EXPIRED", amountMinor: transferAmount.toString() }]);
      const period = await request("/periods", z.object({ id: z.string().uuid() }), {
        provider, kind: "TRANSFER", currency: "USD", startAt: new Date(readinessAt - 300_000).toISOString(), cutoffAt: new Date().toISOString()
      });
      await request(`/periods/${period.id}/reconcile`, z.object({}), { mode: "FULL" });
      const exceptions = await request(`/cases?periodId=${period.id}`, z.object({
        cases: z.array(z.object({
          id: z.string().uuid(), code: z.literal("SUBMISSION_UNCERTAIN"), status: z.literal("OPEN"), exposureMinor: z.string()
        }))
      }));
      assert.equal(exceptions.cases.length, 1);
      assert.equal(exceptions.cases[0]?.exposureMinor, transferAmount.toString());
      log("review-case-opened", { id, periodId: period.id, cases: exceptions.cases, reviews });
    }
    const summary = { runId, variant: options.variant, scenario: options.scenario, id, reference,
      journals: final.journals.map(({ id, sourceOperationType }) => ({ id, sourceOperationType })),
      afterRestart: final.transfer?.status ?? null, durableJobs: final.dispatch.length,
      pgBossSubmissions: final.jobs.length, pgBossScans: final.queueScans.filter((job) => !initialScans.has(job.id)).length,
      providerAttempts: final.provider.attemptCount, providerAcceptances: final.provider.acceptanceCount,
      settlement,
      restartToAcceptanceMs: acceptedAt && Date.parse(acceptedAt) >= readinessAt ? Date.parse(acceptedAt) - readinessAt : null };
    writeFileSync(join(output, "summary.json"), stringify(summary) + "\n");
    console.log(summary);
  } finally {
    await Promise.all([app?.kill(), providerProcess.kill(), prisma.$disconnect()]);
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
