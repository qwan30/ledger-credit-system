import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, openSync, closeSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { availableParallelism, cpus, totalmem } from "node:os";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { issueAccessToken } from "../../tests/support/auth";
import { seedDemoData } from "../../tests/support/fixtures";
import { startLoadProfile } from "./load-profile";
import { railRequest } from "./rail-evidence";
import { prepareMerchantFixture } from "./mixed-load-fixture";
import { startApp, until } from "./process-harness";

const configSchema = z.object({
  variant: z.enum(["A", "B"]),
  rate: z.coerce.number().int().positive(),
  timeUnitSeconds: z.coerce.number().int().positive().default(1),
  duration: z.coerce.number().int().positive(),
  warmupSeconds: z.coerce.number().int().nonnegative().default(0),
  drainSeconds: z.coerce.number().int().positive().default(90),
  mixed: z.enum(["0", "1"]).default("0"),
  profile: z.enum(["0", "1"]).default("0"),
  blockedMs: z.coerce.number().int().min(0).max(120_000).default(0),
  output: z.string().min(1),
  baseline: z.string().optional(),
  k6: z.string().min(1)
});
const acceptedRecord = z.object({ type: z.literal("acceptance"), reference: z.string(), acceptance: z.object({
  acceptedAt: z.string().datetime(),
  command: z.object({ reference: z.string(), kind: z.literal("TRANSFER"), currency: z.literal("USD"), amountMinor: z.literal("1") }),
  result: z.object({ status: z.literal("SETTLED"), currency: z.literal("USD"), amountMinor: z.literal("1") })
}) });
const attemptRecord = z.object({
  type: z.literal("attempt"), reference: z.string(), at: z.string().datetime(), rateLimited: z.boolean().optional()
});
const commitRecord = z.object({ key: z.string(), id: z.string().uuid(), elapsedMs: z.number().nonnegative() });
const k6Result = z.object({ metrics: z.record(z.object({
  count: z.number().optional(), "p(95)": z.number().optional(), "p(99)": z.number().optional()
})) });
const transferJournalTypes = ["INTERBANK_TRANSFER_INITIATED", "INTERBANK_TRANSFER_SETTLED"] as const;

async function countInvalidPostings(prisma: PrismaClient, accountId: string) {
  const [row] = await prisma.$queryRaw<Array<{ invalid: number }>>`
    SELECT COUNT(*)::int AS invalid
    FROM (
      SELECT j.id
      FROM journal_entry j
      LEFT JOIN posting p ON p."journalEntryId" = j.id
      LEFT JOIN ledger_account a ON a.id = p."ledgerAccountId"
      WHERE j."sourceOperationType" IN (${transferJournalTypes[0]}, ${transferJournalTypes[1]})
      GROUP BY j.id, j."sourceOperationType"
      HAVING COUNT(p.id) <> 2 OR COUNT(*) FILTER (
        WHERE p."amountMinor" = 1 AND p.currency = 'USD' AND (
          (j."sourceOperationType" = ${transferJournalTypes[0]} AND
            ((p.direction = 'DEBIT' AND a.category = 'CUSTOMER' AND a."accountId" = ${accountId}::uuid)
            OR (p.direction = 'CREDIT' AND a.category = 'CLEARING')))
          OR (j."sourceOperationType" = ${transferJournalTypes[1]} AND
            ((p.direction = 'DEBIT' AND a.category = 'CLEARING')
            OR (p.direction = 'CREDIT' AND a.category = 'EXTERNAL_SETTLEMENT')))
        )
      ) <> 2 OR COUNT(DISTINCT p.direction) <> 2
    ) checks
  `;
  return row?.invalid ?? 0;
}

function jsonLines(path: string): unknown[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as unknown);
}

function percentile(values: number[], p: number): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1] ?? null;
}

function finished(child: ChildProcess): Promise<number | null> {
  return new Promise((pass, fail) => {
    child.once("error", fail);
    child.once("exit", pass);
  });
}

async function main() {
  const config = configSchema.parse({
    variant: process.argv[2], rate: process.argv[3], duration: process.argv[4], output: process.argv[5],
    timeUnitSeconds: process.env.INTEGRITY_RATE_UNIT_SECONDS,
    warmupSeconds: process.env.INTEGRITY_LOAD_WARMUP_SECONDS,
    drainSeconds: process.env.INTEGRITY_LOAD_DRAIN_SECONDS,
    mixed: process.env.INTEGRITY_LOAD_MIXED,
    profile: process.env.INTEGRITY_LOAD_PROFILE,
    blockedMs: process.env.INTEGRITY_BLOCKED_MS,
    baseline: process.env.INTEGRITY_BASELINE_RUNTIME, k6: process.env.INTEGRITY_K6 ?? "k6"
  });
  const database = new URL(z.string().url().parse(process.env.INTEGRITY_DATABASE_URL));
  assert.equal(database.protocol, "postgresql:");
  assert.equal(database.hostname, "127.0.0.1");
  assert.match(database.pathname, /^\/integrity_[a-z0-9_]+$/);
  const prisma = new PrismaClient({ datasourceUrl: database.href });
  const cwd = process.cwd();
  const appDirectory = config.variant === "A" ? config.baseline : cwd;
  assert.ok(appDirectory, "A requires an isolated baseline checkout with harness files");
  assert.ok(!config.blockedMs || config.variant === "B", "Admission windows require variant B");
  assert.ok(config.mixed === "0" || config.variant === "B", "Merchant workload requires variant B");
  assert.ok(config.mixed === "0" || config.duration >= 15, "Mixed workload needs time for settlement during generation");
  const output = resolve(config.output);
  mkdirSync(output, { recursive: true });
  const providerStore = join(output, "rail.jsonl");
  const commitLog = join(output, "commits.jsonl");
  writeFileSync(commitLog, "", { flag: "wx" });
  const railToken = randomBytes(24).toString("hex");
  const env = {
    ...process.env,
    TSX_DISABLE_CACHE: "1",
    INTEGRITY_BARRIER_KEY: "",
    INTEGRITY_PAUSE_DISPATCH: "0",
    INTEGRITY_PAUSE_INBOX: "0",
    PAYMENT_DISPATCH_PAUSED: "false"
  };
  const rail = startApp(cwd, { ...env, RAIL_SIMULATOR_PORT: "0", RAIL_SIMULATOR_TOKEN: railToken, RAIL_SIMULATOR_STORE: providerStore },
    join(output, "rail.log"), "rail-child.ts");
  let app: ReturnType<typeof startApp> | undefined;
  try {
    assert.equal(await prisma.transferRequest.count(), 0, "Load fixture database must be fresh");
    const fixture = await seedDemoData(prisma);
    const accountId = fixture.checkingAccountId;
    const userToken = await issueAccessToken(prisma, {
      actorType: "CUSTOMER", actorId: fixture.customerId, roles: ["CUSTOMER"],
      expiresInSeconds: config.duration + config.warmupSeconds + 300
    });
    const { origin: railOrigin } = await rail.wait("ready");
    const provider = config.variant === "A" ? "simulator" : "synthetic";
    app = startApp(appDirectory, {
      ...env, NODE_ENV: config.mixed === "1" ? "development" : "production", DATABASE_URL: database.href,
      ...(config.mixed === "1" ? { SUPPORTED_CURRENCIES: "USD,VND" } : {}),
      ...(config.blockedMs > 0 ? { PAYMENT_RAIL_SIMULATOR_CONTRACT: "synthetic-dedup-24h-v1" } : {}),
      INTEGRITY_VARIANT: config.variant, INTEGRITY_COMMIT_LOG: commitLog,
      RATE_LIMIT_MAX: String(config.rate * 90), EXTERNAL_RAIL_DEFAULT_PROVIDER: provider,
      EXTERNAL_RAIL_CALLBACK_SECRET: randomBytes(24).toString("hex"),
      PAYMENT_RAIL_SIMULATOR_URL: railOrigin, PAYMENT_RAIL_SIMULATOR_TOKEN: railToken
    }, join(output, "api.log"));
    const { origin } = await app.wait("ready");
    assert.ok((await fetch(new URL("/api/v1/health/ready", origin))).ok);
    const merchantFixture = config.mixed === "1" ? await prepareMerchantFixture({
      prisma, apiOrigin: origin, customerToken: userToken, railOrigin, railToken,
      operatorToken: await issueAccessToken(prisma, {
        actorType: "OPS", actorId: randomUUID(), roles: ["OPS"], audience: "ops-api",
        expiresInSeconds: config.duration + config.warmupSeconds + 300
      })
    }) : null;
    const cohort = "workload";
    const [databaseVersion] = await prisma.$queryRaw<Array<{ version: string }>>`SELECT version()`;
    const fingerprint = createHash("sha256");
    const recordFile = (root: string, file: string) => {
      const digest = createHash("sha256").update(readFileSync(join(root, file))).digest();
      fingerprint.update(file.replaceAll("\\", "/")).update("\0").update(digest);
    };
    for (const file of ["prisma/schema.prisma", "package-lock.json", "scripts/payment-integrity/app-child.ts"]) {
      recordFile(appDirectory, file);
    }
    for (const [root, folder] of [[appDirectory, "src"], [cwd, "scripts/payment-integrity"],
      [cwd, "scripts/payment-rail-simulator"], [cwd, "tests/support"]] as const) {
      const files = readdirSync(join(root, folder), { recursive: true, encoding: "utf8" }).filter((file) => /\.[jt]s$/.test(file));
      for (const file of files.sort()) recordFile(root, join(folder, file));
    }
    const load = { cohort, variant: config.variant, rate: config.rate, timeUnitSeconds: config.timeUnitSeconds,
      duration: config.duration, warmupSeconds: config.warmupSeconds, drainSeconds: config.drainSeconds, accountId, origin, provider,
      postgres: databaseVersion?.version, node: process.version, cpu: cpus()[0]?.model, logicalCpus: availableParallelism(),
      memoryBytes: totalmem(), baseRevision: execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim(),
      pathHash: fingerprint.digest("hex"), database: database.pathname.slice(1),
      vus: Math.max(5, Math.ceil(config.rate / 2)), maxVus: Math.max(10, config.rate * 2),
      mixedOrderId: merchantFixture?.orderId ?? null, blockedMs: config.blockedMs,
      contract: config.blockedMs > 0 ? "synthetic-dedup-24h-v1" : process.env.PAYMENT_RAIL_SIMULATOR_CONTRACT ?? "synthetic-no-dedup-v1" };
    const configPath = join(output, "config.json");
    writeFileSync(configPath, JSON.stringify(load, null, 2) + "\n");
    if (config.blockedMs) {
      const window = await railRequest(railOrigin, railToken, "/admission-window", { blockedMs: config.blockedMs });
      writeFileSync(join(output, "admission-window.json"), JSON.stringify(window));
    }
    const logfile = openSync(join(output, "k6.log"), "w");
    const backlogLog = join(output, "backlog.jsonl");
    let sample: Promise<void> | undefined;
    const timer = setInterval(() => {
      sample ??= prisma.$queryRaw<Array<{ committed: number; pending: number }>>`
        SELECT COUNT(*)::int AS committed, COUNT(*) FILTER (WHERE status <> 'SETTLED')::int AS pending
        FROM transfer_request
      `.then(([row]) => {
        appendFileSync(backlogLog, JSON.stringify({ at: new Date().toISOString(), ...row }) + "\n");
      }).catch((error: unknown) => {
        appendFileSync(backlogLog, JSON.stringify({ at: new Date().toISOString(), error: String(error) }) + "\n");
      }).finally(() => { sample = undefined; });
    }, 5_000);
    const started = performance.now();
    const k6 = spawn(config.k6, ["run", "--no-color", "--summary-export", join(output, "k6-summary.json"),
      "--out", "csv=" + join(output, "samples.csv"), join(cwd, "scripts/payment-integrity/open-arrival.js")], {
      env: { ...process.env, INTEGRITY_K6_CONFIG: configPath, INTEGRITY_CUSTOMER_TOKEN: userToken },
      stdio: ["ignore", logfile, logfile]
    });
    closeSync(logfile);
    const stopProfile = config.profile === "1" && k6.pid
      ? startLoadProfile(prisma, { api: app.pid, rail: rail.pid, k6: k6.pid }, join(output, "profile.jsonl")) : undefined;
    const loadFinished = finished(k6).finally(async () => {
      clearInterval(timer);
      await Promise.all([sample, stopProfile?.()]);
    });
    const settleDuringLoad = merchantFixture?.closeDuringLoad((config.warmupSeconds + 5) * 1_000);
    const [generation, settlement] = await Promise.allSettled([loadFinished, settleDuringLoad]);
    if (generation.status === "rejected") throw generation.reason;
    if (settlement.status === "rejected") throw settlement.reason;
    const exit = generation.value;
    const mixedSettlement = settlement.value;
    const generationMs = performance.now() - started;
    assert.equal(exit, 0, "k6 failed. See k6.log");
    const settled = () => prisma.transferRequest.count({ where: { status: "SETTLED" } });
    const numberCommitted = await prisma.transferRequest.count();
    const settledAtLoadEnd = await settled();
    const drainStarted = performance.now();
    const drainDeadline = drainStarted + config.drainSeconds * 1_000;
    let settledAtDeadline = settledAtLoadEnd;
    let drainError: string | null = null;
    try {
      await until(async () => {
        const total = await settled();
        if (performance.now() <= drainDeadline) settledAtDeadline = total;
        return settledAtDeadline;
      }, (total) => total === numberCommitted, config.drainSeconds * 1_000, "provider and worker drain");
    } catch (error) {
      drainError = error instanceof Error ? error.message : String(error);
    }
    const drainMs = performance.now() - drainStarted;
    const records = jsonLines(providerStore);
    const transferPrefix = config.variant === "A" ? "simulator_" : "synthetic_";
    const attempts = records.flatMap((event) => {
      const entry = attemptRecord.safeParse(event);
      return entry.success && entry.data.reference.startsWith(transferPrefix) ? [entry.data] : [];
    });
    const events = records.map((event) => acceptedRecord.safeParse(event))
      .flatMap((parsed) => parsed.success ? [parsed.data] : []);
    const commits = jsonLines(commitLog).map((event) => commitRecord.parse(event));
    const settledCount = await settled();
    const balance = await prisma.balanceProjection.findUniqueOrThrow({ where: { accountId } });
    assert.equal(balance.currentMinor, 250_000n - BigInt(numberCommitted));
    const acceptedByReference = new Map(events.map(({ reference, acceptance }) => {
      assert.equal(reference, acceptance.command.reference);
      return [reference, acceptance.acceptedAt];
    }));
    assert.equal(acceptedByReference.size, events.length, "Provider accepted a duplicate transfer");
    const transfers = await prisma.transferRequest.findMany({ select: { id: true, status: true, idempotencyKey: true,
      externalReference: true, amountMinor: true, currency: true } });
    const committedById = new Map(commits.map((entry) => [entry.id, entry]));
    for (const transfer of transfers) {
      assert.equal(transfer.amountMinor, 1n);
      assert.equal(transfer.currency, "USD");
      assert.equal(committedById.get(transfer.id)?.key, transfer.idempotencyKey);
    }
    const referenceByTransfer = new Set(transfers.map(({ externalReference }) => externalReference));
    assert.ok([...acceptedByReference.keys()].every((reference) => referenceByTransfer.has(reference)),
      "Provider accepted an uncommitted reference");
    const effects = await prisma.journalEntry.groupBy({
      by: ["sourceOperationType", "transferRequestId"],
      where: { sourceOperationType: { in: [...transferJournalTypes] } },
      _count: { _all: true }
    });
    const journalByIntent = new Map<string, Set<string>>();
    for (const effect of effects) {
      assert.ok(effect.transferRequestId, "Transfer journal lacks an owning intent");
      assert.equal(effect._count._all, 1, "Intent has a duplicate journal effect");
      const types = journalByIntent.get(effect.transferRequestId) ?? new Set<string>();
      types.add(effect.sourceOperationType);
      journalByIntent.set(effect.transferRequestId, types);
    }
    const attemptsByReference = new Map<string, number>();
    for (const { reference } of attempts) {
      attemptsByReference.set(reference, (attemptsByReference.get(reference) ?? 0) + 1);
    }
    const intentLines = transfers.map((transfer) => {
      const types = journalByIntent.get(transfer.id);
      assert.ok(types && types.has(transferJournalTypes[0]), "Committed transfer lacks its initiation journal");
      assert.equal(types.has(transferJournalTypes[1]), config.variant === "B" && transfer.status === "SETTLED");
      assert.ok(transfer.externalReference);
      const acceptedAt = acceptedByReference.get(transfer.externalReference) ?? null;
      assert.ok(transfer.status !== "SETTLED" || acceptedAt, "Settled transfer lacks provider evidence");
      return JSON.stringify({ ...transfer, amountMinor: transfer.amountMinor.toString(), acceptedAt,
        attempts: attemptsByReference.get(transfer.externalReference) ?? 0, journalTypes: [...types] });
    });
    writeFileSync(join(output, "intents.jsonl"), intentLines.join("\n") + "\n");
    assert.equal(await countInvalidPostings(prisma, accountId), 0, "A journal has unexpected postings");
    assert.equal(commits.length, numberCommitted);
    const measuredCommits = commits.filter(({ key }) => key.startsWith(cohort + "-"));
    const k6Metrics = k6Result.parse(JSON.parse(readFileSync(join(output, "k6-summary.json"), "utf8"))).metrics;
    const backlogs = jsonLines(backlogLog).flatMap((entry) => {
      const parsed = z.object({ pending: z.number() }).safeParse(entry);
      return parsed.success ? [parsed.data.pending] : [];
    });
    let mixedEvidence = null;
    if (merchantFixture && mixedSettlement) {
      await until(
        () => prisma.merchantPaymentCommand.count({ where: { status: { not: "SETTLED" } } }),
        (pending) => pending === 0, config.drainSeconds * 1_000, "merchant dispatch drain"
      );
      const commands = await prisma.merchantPaymentCommand.findMany({ select: { id: true, kind: true, status: true,
        amountMinor: true, reference: true, journalEntryId: true } });
      const merchantAdmissions = jsonLines(providerStore).map((event) => z.object({
        type: z.literal("acceptance"), reference: z.string(), acceptance: z.object({
          result: z.object({ status: z.literal("SETTLED"), amountMinor: z.string(), currency: z.literal("VND") })
        })
      }).safeParse(event)).flatMap((result) => result.success ? [result.data] : []);
      const byReference = new Map(merchantAdmissions.map((entry) => [entry.reference, entry.acceptance.result.amountMinor]));
      assert.equal(byReference.size, merchantAdmissions.length, "Merchant provider admitted duplicate effects");
      assert.equal(commands.length, merchantAdmissions.length);
      for (const command of commands) {
        assert.ok(command.journalEntryId, "Captured or refunded command is missing its journal");
        assert.equal(byReference.get(command.reference), command.amountMinor.toString());
      }
      const captures = commands.filter((command) => command.kind === "MERCHANT_CAPTURE").length - 1;
      const refunds = commands.filter((command) => command.kind === "MERCHANT_REFUND").length;
      const scheduledCaptures = k6Metrics.capture_iterations?.count ?? 0;
      const scheduledRefunds = k6Metrics.refund_iterations?.count ?? 0;
      assert.ok(measuredCommits.length > 0 && captures > 0 && refunds > 0, "Mixed load needs concurrent transfers, captures and refunds");
      assert.equal(captures, scheduledCaptures);
      assert.equal(refunds, scheduledRefunds);
      assert.equal(k6Metrics.dropped_iterations?.count ?? 0, 0);
      assert.equal(k6Metrics.transfer_responses_rejected?.count ?? 0, 0);
      assert.equal(settledAtDeadline, numberCommitted);
      mixedEvidence = {
        settlement: mixedSettlement,
        merchantCommands: commands.length, scheduledCaptures, scheduledRefunds, captures, refunds,
        merchantAdmissions: merchantAdmissions.length
      };
    }
    const limited = attempts.filter(({ rateLimited }) => rateLimited);
    const status = {
      rateLimitedAttempts: limited.length, rateLimitedIntents: new Set(limited.map(({ reference }) => reference)).size,
      variant: config.variant, ratePerSecond: config.rate / config.timeUnitSeconds,
      scheduledMeasured: config.rate * config.duration / config.timeUnitSeconds,
      iterations: k6Metrics.iterations?.count ?? 0, dropped: k6Metrics.dropped_iterations?.count ?? 0,
      measuredIterations: k6Metrics.transfer_iterations_measured?.count ?? measuredCommits.length,
      rejectedResponses: k6Metrics.transfer_responses_rejected?.count ?? 0,
      numberCommitted, measuredCommitted: measuredCommits.length, settledCount, settledAtLoadEnd,
      pendingAtDeadline: numberCommitted - settledAtDeadline,
      providerAttempts: attempts.length, providerAcceptances: events.length,
      commitP95Ms: percentile(measuredCommits.map(({ elapsedMs }) => elapsedMs), 0.95),
      commitP99Ms: percentile(measuredCommits.map(({ elapsedMs }) => elapsedMs), 0.99),
      httpP95Ms: k6Metrics["http_req_duration{scenario:transfers}"]?.["p(95)"] ?? null,
      httpP99Ms: k6Metrics["http_req_duration{scenario:transfers}"]?.["p(99)"] ?? null,
      maximumSampledBacklog: Math.max(0, ...backlogs), lastSampledBacklog: backlogs.at(-1) ?? null,
      generationMs, drainMs, drainError, mixed: mixedEvidence
    };
    writeFileSync(join(output, "summary.json"), JSON.stringify(status, null, 2) + "\n");
    console.log(status);
    if (config.blockedMs) {
      assert.ok(limited.length > 0, "Rate-limit cohort missed the admission barrier");
      for (const { reference, at } of limited) {
        const accepted = acceptedByReference.get(reference);
        assert.ok(accepted && Date.parse(accepted) >= Date.parse(at), "Throttled intent lacks later admission");
      }
      assert.equal(status.dropped, 0);
      assert.equal(status.rejectedResponses, 0);
      assert.equal(status.pendingAtDeadline, 0);
      assert.equal(status.providerAcceptances, status.numberCommitted);
    }
    assert.ok(settledCount <= events.length, "A settled transfer lacks provider evidence");
  } finally {
    await Promise.all([app?.kill(), rail.kill(), prisma.$disconnect()]);
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
