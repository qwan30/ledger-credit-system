import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism, platform, release, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { issueAccessToken } from "../../tests/support/auth";
import { libpqLoopback } from "./libpq-loopback";
import { phase8Http, phase8Id } from "./phase8-api";
import { pg } from "./phase8-postgres";
import { startApp } from "./process-harness";
import { differenceMinor, fixtureRows, scope, seedFixture, settleRows, statementRows } from "./reconciliation-benchmark-fixture";

const modeSchema = z.enum(["FULL", "INCREMENTAL"]);
type Mode = z.infer<typeof modeSchema>;
type FixtureRow = ReturnType<typeof fixtureRows>[number];
const modes: readonly Mode[] = ["FULL", "INCREMENTAL"];
const statementSchema = phase8Id.extend({ checksum: z.string(), sourceChecksum: z.string(), complete: z.literal(true) });
const decisionSchema = phase8Id.extend({
  key: z.string(), code: z.string(), fingerprint: z.string(), exposureMinor: z.string(),
  caseDue: z.boolean(), dueAt: z.string(), references: z.array(z.string()),
  intentIds: z.array(z.string()), statementRowIds: z.array(z.string()), batchKeys: z.array(z.string())
});
const reconciliationSchema = z.object({
  run: phase8Id.extend({ mode: modeSchema, keyCount: z.number().int(), changedCount: z.number().int(), rulesVersion: z.string() }),
  decisions: z.array(decisionSchema), statement: statementSchema
});
const closeSchema = phase8Id.extend({ status: z.literal("INCOMPLETE"), coverage: z.literal(true), totals: z.object({
  matched: z.number().int(), unresolved: z.number().int(), exposureMinor: z.string(), statementNetMinor: z.string()
}) });
const pollIntervalMs = 10;
const sqlTimeoutMs = 30_000;
const settlementPath = "/ops/settlement";

const serialize = (data: unknown) => JSON.stringify(data, (_, value: unknown) => typeof value === "bigint" ? value.toString() : value);
const sha256 = (data: unknown) => createHash("sha256").update(serialize(data)).digest("hex");

function fixtureDatabases() {
  const admin = new URL(z.string().url().parse(process.env.INTEGRITY_DATABASE_URL));
  assert.equal(admin.protocol, "postgresql:");
  assert.equal(admin.hostname, "127.0.0.1");
  assert.match(admin.pathname, /^\/(postgres|integrity_[a-z0-9_]+)$/);
  const bin = resolve(z.string().min(1).parse(process.env.INTEGRITY_PG_BIN));
  const prefix = `integrity_recon_${randomUUID().slice(0, 8)}`;
  const args = ["-h", admin.hostname, "-p", admin.port || "5432", "-U", decodeURIComponent(admin.username), "-w"];
  const credentials = libpqLoopback(decodeURIComponent(admin.password));
  const created = new Set<string>();
  return {
    create(suffix: "snapshot" | "full" | "incremental", template?: string) {
      const name = `${prefix}_${suffix}`;
      pg(bin, "createdb", [...args, ...(template ? ["-T", template] : []), name], credentials);
      created.add(name);
      const url = new URL(admin.href);
      url.pathname = `/${name}`;
      url.search = "?schema=public&connection_limit=2";
      return { url: url.href, name, db: new PrismaClient({ datasourceUrl: url.href }) };
    },
    close() {
      for (const name of created) pg(bin, "dropdb", [...args, "--force", name], credentials);
    }
  };
}

function checkDecisions(decisions: z.infer<typeof decisionSchema>[], rows: FixtureRow[], throughPair: number) {
  const byReference = new Map(decisions.map(({ references, ...decision }) => {
    assert.equal(references.length, 1);
    return [references[0], decision];
  }));
  assert.equal(decisions.length, rows.length);
  assert.equal(byReference.size, rows.length);
  for (const row of rows) {
    const decision = byReference.get(row.reference);
    assert.ok(decision, `Missing decision for ${row.reference}`);
    const dirty = row.availableInPair > 0 && row.availableInPair <= throughPair;
    const code = row.availableInPair === 0 ? "MATCHED" : dirty ? "AMOUNT_MISMATCH" : "MISSING_PROVIDER";
    assert.equal(decision.code, code, row.reference);
    assert.equal(decision.caseDue, dirty);
    assert.deepEqual(decision.intentIds, [row.id]);
    assert.equal(decision.statementRowIds.length, 1);
    assert.equal(decision.exposureMinor, (row.availableInPair === 0 ? 0n : dirty ? differenceMinor : row.amount).toString());
  }
  return sha256(decisions.map((decision) => ({ ...decision, id: undefined })));
}

function reconcile(origin: string, operator: string, periodId: string, mode: Mode) {
  return phase8Http(origin)(`${settlementPath}/periods/${periodId}/reconcile`, reconciliationSchema, {
    bearer: operator, body: { mode }
  });
}

const caseFields = {
  id: true, key: true, code: true, status: true, exposureMinor: true, currency: true, dueAt: true,
  decision: { select: { id: true, fingerprint: true } }
} as const;

async function observeCases(prisma: PrismaClient, periodId: string, keys: string[], clock: number) {
  let lastInvisibleQueryStartedMs = 0;
  for (;;) {
    const queryStartedMs = performance.now() - clock;
    const cases = await prisma.settlementExceptionCase.findMany({
      where: { periodId, key: { in: keys } }, select: caseFields, orderBy: { key: "asc" }
    });
    const observedMs = performance.now() - clock;
    if (cases.length === keys.length) return { observedMs, lastInvisibleQueryStartedMs, cases, observedAt: new Date() };
    if (observedMs >= sqlTimeoutMs) throw new Error(`Timed out observing durable settlement cases for ${keys.join(", ")}`);
    lastInvisibleQueryStartedMs = queryStartedMs;
    await delay(pollIntervalMs);
  }
}

function latency(values: number[]) {
  const ordered = [...values].sort((left, right) => left - right);
  const min = ordered.at(0) ?? null;
  const max = ordered.at(-1) ?? null;
  const middle = Math.floor(ordered.length / 2);
  const median = ordered.length === 0 ? null : ordered.length % 2 === 1
    ? ordered[middle]! : (ordered[middle - 1]! + ordered[middle]!) / 2;
  const p95 = ordered.length >= 20 ? ordered[Math.ceil(ordered.length * 0.95) - 1] ?? null : null;
  return { observations: ordered.length, min, median, max, p95 };
}

async function main() {
  const output = resolve(z.string().min(1).parse(process.argv[2]));
  const pairs = z.coerce.number().int().min(1).max(49).default(30).parse(process.argv[3]);
  const rowCount = z.coerce.number().int().min(pairs * 2 + 1).max(1500).default(500).parse(process.argv[4]);
  const databases = fixtureDatabases();
  const root = process.cwd();
  mkdirSync(output);
  const write = (name: string, data: unknown) => writeFileSync(join(output, name), serialize(data) + "\n", { flag: "wx" });
  const log = (data: unknown) => appendFileSync(join(output, "observations.jsonl"), serialize(data) + "\n");
  const applications = new Set<ReturnType<typeof startApp>>();
  const clients = new Set<PrismaClient>();
  const rows = fixtureRows(rowCount, pairs, new Date(Date.now() - 2_000));
  const effectiveAt = rows[0]!.effectiveAt;
  const startAt = new Date(effectiveAt.getTime() - 60_000).toISOString();
  const cutoffAt = new Date(effectiveAt.getTime() + 1_000).toISOString();
  const statement = statementRows(rows);
  const sourceChecksum = sha256(statement.rows);
  const env = {
    ...process.env, NODE_ENV: "test", TSX_DISABLE_CACHE: "1", BUSINESS_TIMEZONE: "UTC", SUPPORTED_CURRENCIES: "USD",
    RATE_LIMIT_MAX: "5000", PAYMENT_DISPATCH_PAUSED: "true", EXTERNAL_RAIL_DEFAULT_PROVIDER: "simulator",
    PAYMENT_RAIL_SIMULATOR_URL: undefined, PAYMENT_RAIL_SIMULATOR_TOKEN: undefined,
    INTEGRITY_VARIANT: "B", INTEGRITY_PAUSE_DISPATCH: "0", INTEGRITY_PAUSE_INBOX: "0",
    INTEGRITY_BARRIER_KEY: undefined, INTEGRITY_COMMIT_LOG: undefined
  };
  const boot = async (name: string, url: string) => {
    const process = startApp(root, { ...env, DATABASE_URL: url }, join(output, `${name}.log`));
    applications.add(process);
    const { origin } = await process.wait("ready");
    assert.ok((await fetch(new URL("/api/v1/health/ready", origin), { signal: AbortSignal.timeout(5_000) })).ok);
    return { process, origin };
  };
  let stage = "initial setup";
  try {
    const parent = databases.create("snapshot");
    clients.add(parent.db);
    execFileSync(process.execPath, [join(root, "node_modules/prisma/build/index.js"), "migrate", "deploy"], {
      env: { ...env, DATABASE_URL: parent.url }, stdio: "inherit", timeout: 90_000, windowsHide: true
    });
    const [postgres] = await parent.db.$queryRaw<Array<{ version: string }>>`SELECT version()`;
    const ledgerAccounts = await seedFixture(parent.db, rows);
    const operator = await issueAccessToken(parent.db, {
      actorId: randomUUID(), actorType: "OPS", roles: ["OPS"], audience: "ops-api", expiresInSeconds: 1_800
    });
    const seed = await boot("snapshot", parent.url);
    const request = phase8Http(seed.origin);
    const period = await request(`${settlementPath}/periods`, phase8Id, { bearer: operator, body: { ...scope, startAt, cutoffAt } });
    const imported = await request(`${settlementPath}/statements`, statementSchema, { bearer: operator, body: {
      periodId: period.id, sourceFileId: "reconciliation-benchmark-statement", sourceChecksum,
      sourceLabel: "synthetic", complete: true, schemaVersion: 1, ...statement
    } });
    const preflight = await reconcile(seed.origin, operator, period.id, "FULL");
    const baselineDigest = checkDecisions(preflight.decisions, rows, 0);
    assert.equal(await parent.db.settlementExceptionCase.count(), 0);
    await seed.process.kill();
    applications.delete(seed.process);
    await parent.db.$disconnect();
    clients.delete(parent.db);

    write("fixture.json", { scope, startAt, cutoffAt, rows, statement, imported, periodId: period.id, baselineDigest });
    write("configuration.json", {
      node: process.version, postgres: postgres?.version, platform: platform(), release: release(),
      logicalCpuCount: availableParallelism(), totalMemoryBytes: totalmem(), connectionLimit: 2,
      runner: "scripts/payment-integrity/run-reconciliation-benchmark.ts", pairs, rowCount,
      changedKeysPerPair: 2, pollIntervalMs, timeoutMs: sqlTimeoutMs, immediateRequestAfterSourceCommit: true,
      automaticReconciliationDisabled: true, interleaving: "alternating first mode by pair; sequential requests"
    });

    stage = "clone and warm up";
    const clone = async (name: "full" | "incremental") => {
      const fixture = databases.create(name, parent.name);
      clients.add(fixture.db);
      const actual = await boot(name, fixture.url);
      const warmup = await reconcile(actual.origin, operator, period.id, "FULL");
      assert.deepEqual(warmup.statement, imported);
      assert.equal(warmup.run.changedCount, 0);
      assert.equal(checkDecisions(warmup.decisions, rows, 0), baselineDigest);
      return { db: fixture.db, origin: actual.origin };
    };
    const variants = { FULL: await clone("full"), INCREMENTAL: await clone("incremental") };
    const samples: Record<Mode, Array<{ caseVisibilityMs: number; httpMs: number }>> = { FULL: [], INCREMENTAL: [] };
    const pairedCaseDifferenceMs: number[] = [];
    for (let pair = 1; pair <= pairs; pair++) {
      const next = rows.filter(({ availableInPair }) => availableInPair === pair);
      const keys = next.map(({ reference }) => `reference:${reference}`);
      const order = pair % 2 ? modes : [...modes].reverse();
      const observed = new Map<Mode, { decisions: string; cases: string; caseVisibilityMs: number }>();
      for (const mode of order) {
        stage = `pair ${pair} ${mode}`;
        const { db, origin } = variants[mode];
        await settleRows(db, next, ledgerAccounts);
        const sourceConfirmedAt = new Date();
        const clock = performance.now();
        const [http, visibility] = await Promise.allSettled([
          reconcile(origin, operator, period.id, mode).then((response) => ({ response, ms: performance.now() - clock })),
          observeCases(db, period.id, keys, clock)
        ]);
        if (http.status === "rejected") throw http.reason;
        if (visibility.status === "rejected") throw visibility.reason;
        const { response, ms: httpMs } = http.value;
        const { cases: currentCases, observedMs: caseVisibilityMs, ...timing } = visibility.value;
        assert.equal(response.run.mode, mode);
        assert.deepEqual(response.statement, imported);
        assert.equal(response.run.changedCount, 2);
        assert.equal(response.run.keyCount, mode === "FULL" ? rowCount : 2);
        const decisions = checkDecisions(response.decisions, rows, pair);
        for (const item of currentCases) {
          assert.equal(item.code, "AMOUNT_MISMATCH");
          assert.equal(item.status, "OPEN");
          assert.equal(item.exposureMinor, differenceMinor);
          const decision = response.decisions.find(({ key }) => key === item.key);
          assert.ok(decision);
          assert.equal(decision.id, item.decision.id);
          assert.equal(decision.fingerprint, item.decision.fingerprint);
        }
        const allCases = await db.settlementExceptionCase.findMany({
          where: { periodId: period.id }, orderBy: { key: "asc" }, select: caseFields
        });
        assert.equal(allCases.length, 2 * pair);
        const cases = sha256(allCases.map(({ decision, ...item }) => ({ ...item, id: undefined, fingerprint: decision.fingerprint })));
        samples[mode].push({ httpMs, caseVisibilityMs });
        observed.set(mode, { decisions, cases, caseVisibilityMs });
        log({ type: "run", pair, mode, position: order.indexOf(mode) + 1, periodId: period.id, statementId: imported.id,
          sourceConfirmedAt, ...timing, caseVisibilityMs, httpMs, run: response.run, decisions, cases, currentCases,
          source: next.map(({ id: intentId, reference, eventId, settledId, amount, statementDelta }) => ({
            intentId, reference, eventId, journalId: settledId, amount, statementDelta
          }))
        });
      }
      const full = observed.get("FULL")!;
      const incremental = observed.get("INCREMENTAL")!;
      assert.equal(full.decisions, incremental.decisions, `Decision parity at pair ${pair}`);
      assert.equal(full.cases, incremental.cases, `Case parity at pair ${pair}`);
      pairedCaseDifferenceMs.push(full.caseVisibilityMs - incremental.caseVisibilityMs);
      log({ type: "pair-verified", pair, decisions: full.decisions, cases: full.cases });
    }

    stage = "close and report";
    for (const mode of modes) {
      const close = await phase8Http(variants[mode].origin)(`${settlementPath}/periods/${period.id}/close`, closeSchema,
        { bearer: operator, key: "reconciliation-benchmark-close", body: {} });
      assert.deepEqual(close.totals, {
        matched: rowCount - 2 * pairs, unresolved: 2 * pairs,
        exposureMinor: (2n * BigInt(pairs) * differenceMinor).toString(), statementNetMinor: statement.control.netMinor
      });
      log({ type: "close-verified", mode, periodId: period.id, close });
    }
    const measurements = Object.fromEntries(modes.map((mode) => [mode, {
      caseVisibilityMs: latency(samples[mode].map(({ caseVisibilityMs }) => caseVisibilityMs)),
      httpMs: latency(samples[mode].map(({ httpMs }) => httpMs))
    }]));
    const fullP95 = measurements.FULL?.caseVisibilityMs.p95 ?? null;
    const incrementalP95 = measurements.INCREMENTAL?.caseVisibilityMs.p95 ?? null;
    const caseVisibilityP95Reduction = fullP95 && incrementalP95 !== null ? 1 - incrementalP95 / fullP95 : null;
    const summary = { pairs, statementRows: rowCount, durableCasesPerMode: 2 * pairs, falseClears: 0, runErrors: 0,
      measurements, pairedCaseDifferenceMs: latency(pairedCaseDifferenceMs), caseVisibilityP95Reduction,
      targetMet: caseVisibilityP95Reduction === null ? null : caseVisibilityP95Reduction >= 0.30,
      limits: ["Synthetic offsets, normal settlement matcher and real PostgreSQL and HTTP. Source fixture writes bypass the provider adapter.",
        "One warm single-currency transfer period. Two dirty keys per run. No concurrent offered load or production scheduler delay.",
        "Commit acknowledgment and first positive SQL observation bound visibility on the runner's monotonic clock. Polls add delay and IO.",
        "Nearest-rank p95 over paired runs when there are at least 20 complete observations per mode. Paired work shares one database host."] };
    write("summary.json", summary);
    console.log(serialize(summary));
  } catch (error) {
    log({ type: "run-failed", stage, message: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    await Promise.all([...applications].map((application) => application.kill()));
    await Promise.all([...clients].map((client) => client.$disconnect()));
    databases.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
