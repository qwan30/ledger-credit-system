import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { issueAccessToken } from "../../tests/support/auth";
import { seedDemoData } from "../../tests/support/fixtures";
import { startBackgroundLoad, startFaultIngress } from "./fault-load-ingress";
import { startApp, until } from "./process-harness";
import { railRequest } from "./rail-evidence";
import { assertLedger, assertProvider, readEvidence, transferAmount } from "./transfer-oracle";

const settings = z.object({
  variant: z.enum(["A", "B"]),
  scenario: z.enum(["commit-before-submit", "lost-ack-dedup", "lost-ack-no-dedup", "lost-ack-no-dedup-review"]),
  output: z.string().min(1),
  database: z.string().url(),
  baseline: z.string().min(1).optional(),
  k6: z.string().min(1).default("k6"),
  rate: z.coerce.number().int().min(1).max(50).default(3),
  timeUnitSeconds: z.coerce.number().int().min(1).max(60).default(8),
  duration: z.coerce.number().int().min(30).max(600).default(210),
  observationMs: z.coerce.number().int().min(1_000).max(240_000).default(145_000),
  drainMs: z.coerce.number().int().min(1_000).max(240_000).default(45_000)
});

const k6Summary = z.object({ metrics: z.record(z.object({ count: z.number().int().nonnegative().optional() })) });
const providerAdmission = z.object({
  type: z.literal("acceptance"),
  reference: z.string(),
  acceptance: z.object({
    command: z.object({ kind: z.literal("TRANSFER"), reference: z.string(), amountMinor: z.string(), currency: z.string() }),
    result: z.object({ status: z.literal("SETTLED"), reference: z.string(), amountMinor: z.string(), currency: z.string() })
  })
});
const operationResponse = z.object({ data: z.unknown() });
const stringify = (input: unknown) => JSON.stringify(input, (_, value: unknown) =>
  typeof value === "bigint" ? value.toString() : value);

async function parkSelectedDispatch(prisma: PrismaClient, key: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`CREATE TABLE fixture_fault_load_selected_key (key text PRIMARY KEY)`;
    await tx.$executeRaw`INSERT INTO fixture_fault_load_selected_key (key) VALUES (${key})`;
    await tx.$executeRaw`
      CREATE FUNCTION fixture_fault_load_park_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.kind = 'TRANSFER' AND EXISTS (
          SELECT 1 FROM transfer_request transfer
          JOIN fixture_fault_load_selected_key selected ON selected.key = transfer."idempotencyKey"
          WHERE transfer.id = NEW."intentId"
        ) THEN
          NEW."nextActionAt" := CURRENT_TIMESTAMP + interval '1 day';
        END IF;
        RETURN NEW;
      END;
      $$
    `;
    await tx.$executeRaw`
      CREATE TRIGGER fixture_fault_load_park_dispatch
      BEFORE INSERT ON payment_dispatch FOR EACH ROW EXECUTE FUNCTION fixture_fault_load_park_dispatch()
    `;
  });
}

async function releaseSelectedDispatch(prisma: PrismaClient, intentId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const released = await tx.paymentDispatch.updateMany({
      where: { intentId, kind: "TRANSFER", status: "READY", firstSendAt: null, nextActionAt: { gt: now } },
      data: { nextActionAt: now }
    });
    assert.equal(released.count, 1, "Exactly the held, unsent outbox row must be released");
    await tx.$executeRaw`DROP TRIGGER fixture_fault_load_park_dispatch ON payment_dispatch`;
    await tx.$executeRaw`DROP FUNCTION fixture_fault_load_park_dispatch()`;
    await tx.$executeRaw`DROP TABLE fixture_fault_load_selected_key`;
  });
}

async function openReviewCase(input: {
  prisma: PrismaClient; origin: string; operator: string; id: string; provider: string; windowStart: number;
}) {
  const headers = { authorization: `Bearer ${input.operator}`, "content-type": "application/json",
    "idempotency-key": input.id };
  const request = async (path: string, body?: object) => {
    const response = await fetch(new URL(`/api/v1/ops/settlement${path}`, input.origin), {
      method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000)
    });
    assert.equal(response.status, 200, path);
    return operationResponse.parse(await response.json()).data;
  };
  const reviews = z.array(z.object({ intentId: z.string(), reason: z.string(), amountMinor: z.string() }))
    .parse(await request("/dispatch-review")).filter(({ intentId }) => intentId === input.id);
  assert.deepEqual(reviews, [{ intentId: input.id, reason: "VERIFICATION_DEADLINE_EXPIRED", amountMinor: transferAmount.toString() }]);
  const { id: periodId } = z.object({ id: z.string().uuid() }).parse(await request("/periods", {
    provider: input.provider, kind: "TRANSFER", currency: "USD", startAt: new Date(input.windowStart).toISOString(),
    cutoffAt: new Date().toISOString()
  }));
  await request(`/periods/${periodId}/reconcile`, { mode: "FULL" });
  const cases = await input.prisma.settlementExceptionCase.findMany({
    where: { periodId, decision: { intentIds: { has: input.id } } },
    select: { id: true, code: true, status: true, exposureMinor: true }
  });
  assert.deepEqual(cases.map(({ code, status, exposureMinor }) => ({ code, status, exposureMinor })), [
    { code: "SUBMISSION_UNCERTAIN", status: "OPEN", exposureMinor: transferAmount }
  ]);
  return { periodId, cases, reviews };
}

async function main() {
  const config = settings.parse({
    variant: process.argv[2], scenario: process.argv[3], output: process.argv[4], database: process.env.INTEGRITY_DATABASE_URL,
    baseline: process.env.INTEGRITY_BASELINE_RUNTIME, k6: process.env.INTEGRITY_K6, rate: process.env.INTEGRITY_FAULT_RATE,
    timeUnitSeconds: process.env.INTEGRITY_RATE_UNIT_SECONDS, duration: process.env.INTEGRITY_FAULT_LOAD_SECONDS,
    observationMs: process.env.INTEGRITY_FAULT_OBSERVATION_MS, drainMs: process.env.INTEGRITY_FAULT_DRAIN_MS
  });
  const database = new URL(config.database);
  assert.equal(database.protocol, "postgresql:");
  assert.equal(database.hostname, "127.0.0.1");
  assert.match(database.pathname, /^\/integrity_[a-z0-9_]+$/, "Use a dedicated local fixture database");
  const lostAck = config.scenario !== "commit-before-submit";
  const review = config.scenario === "lost-ack-no-dedup-review";
  const dedup = config.scenario === "commit-before-submit" || config.scenario === "lost-ack-dedup";
  if (lostAck) assert.equal(config.variant, "B", "Lost-ACK scenarios need the dispatch outbox");
  assert.ok(config.variant !== "A" || config.observationMs >= 75_000,
    "A requires an observation window of at least 75s and an actual reconciliation scan");
  assert.ok(!review || config.observationMs >= 123_000, "Review requires the real 120s verification deadline plus poll time");
  const root = process.cwd();
  const appDirectory = config.variant === "A" ? config.baseline : root;
  assert.ok(appDirectory, "Variant A requires the isolated baseline runtime");
  const output = resolve(config.output);
  mkdirSync(output, { recursive: true });
  const timeline = join(output, "timeline.jsonl");
  writeFileSync(timeline, "", { flag: "wx" });
  const runId = randomUUID();
  const key = `selected-${runId}`;
  const cohort = `background-${runId}`;
  const provider = config.variant === "A" ? "simulator" : "synthetic";
  const log = (event: string, evidence: object = {}) => appendFileSync(timeline,
    stringify({ runId, event, at: new Date().toISOString(), ...evidence }) + "\n");
  const prisma = new PrismaClient({ datasourceUrl: database.href });
  const railToken = randomBytes(24).toString("hex");
  const railStore = join(output, "rail.jsonl");
  const railProcess = startApp(root, {
    ...process.env, TSX_DISABLE_CACHE: "1", RAIL_SIMULATOR_TOKEN: railToken, RAIL_SIMULATOR_PORT: "0",
    RAIL_SIMULATOR_STORE: railStore
  }, join(output, "rail.log"), "rail-child.ts");
  const windowStart = Date.now();
  let offered = 0;
  let whileReady = 0;
  let whileOffline = 0;
  let eligibility = 0;
  let injected = 0;
  let app: ReturnType<typeof startApp> | undefined;
  let ingress: Awaited<ReturnType<typeof startFaultIngress>> | undefined;
  let load: ReturnType<typeof startBackgroundLoad> | undefined;
  let id: string | undefined;
  let recovery: object | undefined;
  let background: object | undefined;
  let failure: unknown;
  const drainAbort = new AbortController();
  let backgroundObservation: Promise<void> | undefined;
  let backgroundFailure: Error | undefined;
  const offeredKeys = new Set<string>();
  const proxyAcceptedKeys = new Set<string>();
  const backgroundPrefix = cohort + "-";
  try {
    const gateway = ingress = await startFaultIngress({
      offer(requestKey, backendReady) {
        if (!requestKey.startsWith(backgroundPrefix)) return;
        offered += 1;
        offeredKeys.add(requestKey);
        if (backendReady) whileReady += 1;
        else whileOffline += 1;
        log("background-offered", { key: requestKey, backendReady });
      },
      result(requestKey, status) {
        if (!requestKey.startsWith(backgroundPrefix)) return;
        if (status === 202) proxyAcceptedKeys.add(requestKey);
        log("background-response", { key: requestKey, status });
      }
    });
    assert.equal(await prisma.transferRequest.count(), 0, "Use a fresh migrated database per injected fault");
    if (config.variant === "B") await parkSelectedDispatch(prisma, key);
    const fixture = await seedDemoData(prisma);
    const accountId = fixture.checkingAccountId;
    const [{ origin: railOrigin }, customer, balance] = await Promise.all([
      railProcess.wait("ready"),
      issueAccessToken(prisma, { actorType: "CUSTOMER", actorId: fixture.customerId, roles: ["CUSTOMER"],
        expiresInSeconds: config.duration + 300 }),
      prisma.balanceProjection.findUniqueOrThrow({ where: { accountId } })
    ]);
    const railHealthy = async () => assert.ok((await fetch(new URL("/ready", railOrigin), { signal: AbortSignal.timeout(10_000) })).ok);
    const env = {
      ...process.env, NODE_ENV: "production", TSX_DISABLE_CACHE: "1", DATABASE_URL: database.href,
      INTEGRITY_VARIANT: config.variant, INTEGRITY_PAUSE_INBOX: "0", INTEGRITY_COMMIT_LOG: "",
      RATE_LIMIT_MAX: String(config.rate * 90), EXTERNAL_RAIL_DEFAULT_PROVIDER: provider,
      PAYMENT_DISPATCH_PAUSED: "false", INTEGRITY_PAUSE_DISPATCH: "0",
      PAYMENT_RAIL_SIMULATOR_URL: railOrigin, PAYMENT_RAIL_SIMULATOR_TOKEN: railToken,
      PAYMENT_RAIL_SIMULATOR_CONTRACT: dedup ? "synthetic-dedup-24h-v1" : "synthetic-no-dedup-v1",
      EXTERNAL_RAIL_CALLBACK_SECRET: randomBytes(24).toString("hex"), EXTERNAL_RAIL_RECONCILIATION_MIN_AGE_SECONDS: "1"
    };
    const start = async (parkSelected: boolean) => {
      const current = app = startApp(appDirectory, { ...env, INTEGRITY_BARRIER_KEY: parkSelected ? key : "",
        INTEGRITY_BARRIER_BOUNDARY: "after-commit" }, join(output, "api.log"));
      const { origin } = await current.wait("ready");
      const [apiReady] = await Promise.all([
        fetch(new URL("/api/v1/health/ready", origin), { signal: AbortSignal.timeout(10_000) }), railHealthy()
      ]);
      assert.ok(apiReady.ok);
      gateway.routeTo(origin);
      log("app-ready", { pid: current.pid, id, selectedHoldArmed: parkSelected && config.variant === "B" });
      return { current, origin, at: Date.now() };
    };
    const kill = async (running: ReturnType<typeof startApp>, boundary: string) => {
      gateway.routeTo();
      const stopped = await running.kill();
      assert.equal(stopped.signal, "SIGKILL");
      log("app-stopped", { pid: running.pid, boundary, id, ...stopped });
    };
    log("started", { variant: config.variant, scenario: config.scenario, rate: config.rate,
      timeUnitSeconds: config.timeUnitSeconds, duration: config.duration, observationMs: config.observationMs,
      drainMs: config.drainMs, provider, dedup });
    const initial = await start(true);
    const configPath = join(output, "k6-config.json");
    writeFileSync(configPath, stringify({ origin: gateway.origin, accountId: fixture.savingsAccountId, provider,
      cohort, rate: config.rate, timeUnitSeconds: config.timeUnitSeconds, duration: config.duration,
      warmupSeconds: 0, vus: Math.max(5, config.rate), maxVus: Math.max(10, 2 * config.rate), mixedOrderId: null }) + "\n");
    load = startBackgroundLoad({ k6: config.k6, cwd: root, output, config: configPath, token: customer });
    const backgroundFilter = { idempotencyKey: { startsWith: backgroundPrefix } };
    backgroundObservation = load.exited.then(async (exit) => {
      assert.equal(exit.code, 0, exit.error ?? "See k6.log");
      const { metrics } = k6Summary.parse(JSON.parse(readFileSync(join(output, "k6-summary.json"), "utf8")));
      const iterations = metrics.transfer_iterations_measured?.count ?? 0;
      const rejected = metrics.transfer_responses_rejected?.count ?? 0;
      const clientAccepted = iterations - rejected;
      const deadlineMs = exit.endedAtMs + config.drainMs;
      let firstAllSettledAt: number | undefined;
      while (Date.now() < deadlineMs) {
        drainAbort.signal.throwIfAborted();
        const unsettled = await prisma.transferRequest.count({ where: { ...backgroundFilter, status: { not: "SETTLED" } } });
        if (!unsettled) firstAllSettledAt ??= Date.now();
        else firstAllSettledAt = undefined;
        await delay(Math.max(0, Math.min(500, deadlineMs - Date.now())), undefined, { signal: drainAbort.signal });
      }
      drainAbort.signal.throwIfAborted();
      const transfers = await prisma.transferRequest.findMany({
        where: { OR: [backgroundFilter, { idempotencyKey: key }] },
        select: { id: true, externalReference: true, status: true, idempotencyKey: true, amountMinor: true, currency: true }
      });
      const committed = transfers.filter(({ idempotencyKey }) => idempotencyKey.startsWith(backgroundPrefix));
      const committedKeys = new Set(committed.map(({ idempotencyKey }) => idempotencyKey));
      const references = new Map(transfers.map((transfer) => [transfer.externalReference, transfer]));
      const invalidTransferReferences = transfers.filter(({ id: transferId, externalReference }) =>
        externalReference !== `${provider}_${transferId}`);
      const railLines = existsSync(railStore) ? readFileSync(railStore, "utf8").trim().split("\n").filter(Boolean) : [];
      const admissions = railLines.flatMap((line) => {
        const record: unknown = JSON.parse(line);
        return z.object({ type: z.string() }).parse(record).type === "acceptance" ? [providerAdmission.parse(record)] : [];
      });
      const admissionRefs = new Set(admissions.map(({ reference }) => reference));
      const orphanAdmissions = admissions.filter(({ reference }) => !references.has(reference));
      const inconsistentAdmissions = admissions.filter(({ reference, acceptance: { command, result } }) => {
        const transfer = references.get(reference);
        return command.reference !== reference || result.reference !== reference || command.amountMinor !== result.amountMinor ||
          command.currency !== result.currency ||
          (transfer && (transfer.amountMinor.toString() !== command.amountMinor || transfer.currency !== command.currency));
      });
      const settlements = committed.filter(({ status }) => status === "SETTLED");
      const unprovenSettlements = settlements.filter(({ externalReference }) =>
        !externalReference || !admissionRefs.has(externalReference));
      const unresolved = committed.filter(({ status }) => status !== "SETTLED");
      background = { offered, whileOffline, nominalScheduled: config.rate * config.duration / config.timeUnitSeconds,
        iterations, rejected, clientAccepted, dropped: metrics.dropped_iterations?.count ?? 0, committed: committed.length,
        committedWithoutAcceptedResponse: committed.length - clientAccepted, proxyAcceptedResponses: proxyAcceptedKeys.size,
        providerAdmissions: admissions.filter(({ reference }) =>
          references.get(reference)?.idempotencyKey.startsWith(backgroundPrefix)).length,
        settled: settlements.length, unresolved: unresolved.length, unresolvedRefs: unresolved.map(({ externalReference }) => externalReference),
        orphanAdmissionRefs: orphanAdmissions.map(({ reference }) => reference),
        duplicateAdmissions: admissions.length - admissionRefs.size,
        invalidTransferIds: invalidTransferReferences.map(({ id: transferId }) => transferId),
        inconsistentAdmissionRefs: inconsistentAdmissions.map(({ reference }) => reference),
        unprovenSettlementRefs: unprovenSettlements.map(({ externalReference }) => externalReference),
        drainDeadlineAt: new Date(deadlineMs).toISOString(), sampledAt: new Date().toISOString(),
        drainMet: unresolved.length === 0,
        firstAllSettledAfterLoadMs: firstAllSettledAt === undefined ? null : firstAllSettledAt - exit.endedAtMs };
      log("background-complete", background);
      assert.equal(offered, offeredKeys.size, "Background offers reused an idempotency key");
      assert.equal(iterations, offered, "k6 did not complete every observed ingress offer");
      assert.ok(clientAccepted >= 0 && clientAccepted <= proxyAcceptedKeys.size, "Accepted response count contradicts proxy receipts");
      assert.ok([...proxyAcceptedKeys].every((requestKey) => committedKeys.has(requestKey)), "A proxy 202 has no committed transfer");
      assert.ok(committed.every(({ idempotencyKey }) => offeredKeys.has(idempotencyKey)), "Background commit has no ingress offer");
      assert.equal(invalidTransferReferences.length, 0, "A committed transfer has an invalid provider reference");
      assert.equal(orphanAdmissions.length, 0, "Provider admitted a reference without a committed transfer");
      assert.equal(admissions.length, admissionRefs.size, "Duplicate provider effect");
      assert.equal(inconsistentAdmissions.length, 0, "Provider and committed transfer disagree on reference, amount, or currency");
      assert.equal(unprovenSettlements.length, 0, "Background settled without a provider admission");
    }).catch((error: unknown) => {
      backgroundFailure = error instanceof Error ? error : new Error("Background workload failed", { cause: error });
    });
    await until(() => prisma.transferRequest.count({ where: backgroundFilter }), (count) => count >= 2,
      Math.max(30_000, config.timeUnitSeconds * 2_000), "two committed background offers before selecting the fault");
    const initiallySettled = await until(() => prisma.transferRequest.count({ where: { ...backgroundFilter, status: "SETTLED" } }),
      (count) => count > 0, 30_000, "background dispatch made progress before injection");
    log("background-active-before-injection", { offered, settled: initiallySettled });
    const selected = fetch(new URL("/api/v1/transfers", gateway.origin), {
      method: "POST", headers: { authorization: `Bearer ${customer}`, "content-type": "application/json",
        "idempotency-key": key, "x-correlation-id": runId },
      body: stringify({ sourceAccountId: accountId, destination: { type: "EXTERNAL_BANK", provider, bankCode: "BANK01",
        accountNumber: "12345678", accountName: "Synthetic Fault Fixture" }, amount: { currency: "USD", minorUnits: transferAmount.toString() } }),
      signal: AbortSignal.timeout(35_000)
    }).then((response) => ({ status: response.status }), (error: unknown) => ({ error: String(error) }));
    const barrier = await initial.current.wait("barrier");
    id = barrier.id;
    const intentId = id;
    const reference = `${provider}_${intentId}`;
    const inspect = () => readEvidence(prisma, intentId, accountId, railOrigin, railToken, reference);
    const control = (payload: object) => railRequest(railOrigin, railToken, `/controls/${encodeURIComponent(reference)}`, payload);
    const parked = await inspect();
    assert.equal(barrier.boundary, "after-commit");
    assert.equal(parked.transfer?.externalReference, reference);
    assert.equal(parked.transfer?.status, "PENDING_EXTERNAL");
    assertLedger(parked, accountId, balance.currentMinor, "initiated");
    assertProvider(parked, reference, 0);
    assert.equal(parked.provider.attemptCount, 0);
    assert.deepEqual(parked.events.map(({ eventType }) => eventType), ["SUBMITTED"]);
    assert.equal(parked.jobs.length, 0);
    assert.deepEqual(parked.dispatch, config.variant === "B" ? [{ status: "READY", firstSendAt: null, reference }] : []);
    if (config.variant === "B") {
      const held = await prisma.paymentDispatch.findUniqueOrThrow({ where: { intentId_kind: { intentId, kind: "TRANSFER" } } });
      assert.ok(held.nextActionAt.getTime() > Date.now(), "Fixture must hold the selected unclaimed outbox");
      assert.equal(held.leaseVersion, 0);
    }
    log("commit-before-submit-confirmed", { id, reference, offered, pid: initial.current.pid, evidence: parked });
    if (!lostAck) eligibility = 1;
    if (lostAck) await control({ pauseAfterAccept: true, deduplicate: dedup });
    const offersAtFault = offered;
    await kill(initial.current, "commit-before-submit");
    if (!lostAck) injected = 1;
    if (config.variant === "B") {
      await releaseSelectedDispatch(prisma, intentId);
      log("selected-dispatch-released", { id, reference });
    }
    const selectedHttp = await selected;
    if ("status" in selectedHttp) assert.notEqual(selectedHttp.status, 202, "Selected intent returned before process death");
    log("selected-http-result", selectedHttp);
    let restarted = await start(false);
    let offersAtInjection = offersAtFault;
    if (lostAck) {
      const admitted = await until(inspect, ({ dispatch, provider: evidence }) =>
        dispatch[0]?.status === "SENDING" && evidence.attemptCount === 1 && evidence.acceptanceCount === 1,
      20_000, "provider admission with sender blocked before response");
      assertLedger(admitted, accountId, balance.currentMinor, "initiated");
      assertProvider(admitted, reference, 1);
      assert.equal(admitted.events.some(({ processedAt }) => processedAt !== null), false);
      const attempt = await prisma.paymentDispatch.findUniqueOrThrow({ where: { intentId_kind: { intentId, kind: "TRANSFER" } },
        select: { leaseExpiresAt: true, firstSendAt: true, verificationDeadlineAt: true } });
      assert.ok(attempt.leaseExpiresAt && attempt.leaseExpiresAt.getTime() > Date.now());
      log("lost-ack-confirmed", { id, reference, offered, attempt, pid: restarted.current.pid, evidence: admitted });
      offersAtInjection = offered;
      eligibility = 1;
      await kill(restarted.current, "provider-admitted-no-ack");
      injected = 1;
      const hideUntil = dedup || review ? new Date(Date.now() + 110_000 + config.observationMs).toISOString() : null;
      await control({ pauseAfterAccept: false, queryHiddenUntil: hideUntil });
      log("post-admission-lookup-policy", { id, reference, queryHiddenUntil: hideUntil });
      restarted = await start(false);
    }
    const readyOffersAtRestart = whileReady;
    await until(() => Promise.resolve(whileReady), (count) => count > readyOffersAtRestart,
      Math.max(15_000, config.timeUnitSeconds * 2_000), "continued open arrivals after final restart");
    const expectSettled = config.variant === "B" && !review;
    if (expectSettled || review) {
      const readStatus = async () => {
        const transfer = await prisma.transferRequest.findUniqueOrThrow({ where: { id: intentId }, select: { status: true } });
        const dispatch = await prisma.paymentDispatch.findUniqueOrThrow({
          where: { intentId_kind: { intentId, kind: "TRANSFER" } }, select: { status: true }
        });
        return { transfer: transfer.status, dispatch: dispatch.status };
      };
      await until(readStatus, (state) => review ? state.dispatch === "REVIEW" : state.transfer === "SETTLED",
        Math.max(1, restarted.at + config.observationMs - Date.now()), review ? "dispatch review deadline" : "settlement after restart");
    } else {
      await delay(Math.max(0, restarted.at + config.observationMs - Date.now()));
    }
    const final = await inspect();
    assertLedger(final, accountId, balance.currentMinor, expectSettled ? "settled" : "initiated");
    assertProvider(final, reference, config.variant === "B" ? 1 : 0);
    assert.equal(final.provider.attemptCount, config.variant === "A" ? 0 : config.scenario === "lost-ack-dedup" ? 2 : 1);
    assert.equal(final.transfer?.status, expectSettled ? "SETTLED" : "PENDING_EXTERNAL");
    assert.equal(final.events.some((entry) => entry.processedAt && ["ACKNOWLEDGED", "SETTLED"].includes(entry.eventType)), expectSettled);
    if (config.variant === "A") {
      assert.ok(final.queueScans.some(({ id: jobId }) => !parked.queueScans.some(({ id: oldId }) => oldId === jobId)),
        "Baseline did not complete a reconciliation scan after the crash");
    }
    const reviewCase = review ? await openReviewCase({ prisma, origin: restarted.origin, id,
      operator: await issueAccessToken(prisma, { actorType: "OPS", actorId: runId, roles: ["OPS"], audience: "ops-api" }),
      provider, windowStart }) : null;
    const acceptedAt = final.provider.acceptances[0]?.acceptedAt;
    recovery = { id, reference, selectedHttp, final, reviewCase, recoveredAfterRestart: expectSettled,
      restartToNewAdmissionMs: acceptedAt && Date.parse(acceptedAt) >= restarted.at ? Date.parse(acceptedAt) - restarted.at : null,
      observedAfterReadinessMs: Date.now() - restarted.at, offersAtInjection };
    log("recovery-observed", recovery);
    await backgroundObservation;
    if (backgroundFailure !== undefined) throw backgroundFailure;
  } catch (error) {
    failure = error;
    log("failed", { id, eligible: eligibility, injected, error: String(error) });
    throw error;
  } finally {
    drainAbort.abort();
    try {
      await load?.stop();
      await backgroundObservation;
      writeFileSync(join(output, "summary.json"), stringify({ runId, variant: config.variant, scenario: config.scenario,
        selected: 1, eligible: eligibility, missedBarrier: 1 - eligibility, injected, id, offered, whileReady, whileOffline, recovery, background,
        failure: failure instanceof Error ? failure.message : failure === undefined ? null : "Unknown failure" }) + "\n");
    } finally {
      await Promise.all([app?.kill(), railProcess.kill(), ingress?.close(), prisma.$disconnect()]);
    }
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
