import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { libpqLoopback } from "./libpq-loopback";

const designSchema = z.object({
  calibrationEvidence: z.string().min(1),
  pairs: z.number().int().min(5),
  rate: z.number().int().positive(),
  timeUnitSeconds: z.number().int().positive(),
  warmupSeconds: z.number().int().nonnegative(),
  measurementSeconds: z.number().int().positive(),
  drainSeconds: z.number().int().positive(),
  initialCohort: z.string().regex(/^[a-z0-9_]+$/).max(32),
  maximumCommitP99Ratio: z.number().positive(),
  maximumCommitP99Ms: z.number().positive(),
  minimumP99SamplesPerVariant: z.number().int().min(100)
});
const summarySchema = z.object({
  variant: z.enum(["A", "B"]), ratePerSecond: z.number(), scheduledMeasured: z.number(),
  iterations: z.number(), measuredIterations: z.number(), dropped: z.number(), rejectedResponses: z.number(),
  numberCommitted: z.number(), measuredCommitted: z.number(), settledCount: z.number(),
  settledAtLoadEnd: z.number(), pendingAtDeadline: z.number(), providerAttempts: z.number(), providerAcceptances: z.number(),
  commitP95Ms: z.number().nullable(), commitP99Ms: z.number().nullable(),
  httpP95Ms: z.number().nullable(), httpP99Ms: z.number().nullable(), maximumSampledBacklog: z.number(),
  lastSampledBacklog: z.number().nullable(), generationMs: z.number(), drainMs: z.number(),
  drainError: z.string().nullable()
});
type Variant = z.infer<typeof summarySchema>["variant"];
type Summary = z.infer<typeof summarySchema>;
type Pair = { pair: number; order: Variant[]; a: Summary; b: Summary; commitP99Ratio: number | null; clean: boolean };

const inputPlan = z.string().min(1).parse(process.argv[2]);
const planBuffer = readFileSync(inputPlan);
const plan = designSchema.parse(JSON.parse(planBuffer.toString("utf8").replace(/^\uFEFF/, "")));
const output = resolve(z.string().min(1).parse(process.argv[3]));
const resume = process.argv[4] === "--resume";
assert.ok(!existsSync(join(output, "report.json")), "Completed reports are immutable");
const fixture = new URL(z.string().url().parse(process.env.INTEGRITY_DATABASE_URL));
assert.equal(fixture.protocol, "postgresql:");
assert.equal(fixture.hostname, "127.0.0.1");
assert.match(fixture.pathname, /^\/integrity_[a-z0-9_]+$/);
const candidate = process.cwd();
const baseline = resolve(z.string().min(1).parse(process.env.INTEGRITY_BASELINE_RUNTIME));
assert.notEqual(candidate, baseline);
const phases = [baseline, candidate];
const harnessName = "scripts/payment-integrity/app-child.ts";
assert.deepEqual(readFileSync(join(baseline, harnessName)), readFileSync(join(candidate, harnessName)),
  "Baseline and candidate need identical commit instrumentation");
const sharedEnvironment = {
  ...process.env,
  TSX_DISABLE_CACHE: "1",
  INTEGRITY_LOAD_PROFILE: "0",
  INTEGRITY_LOAD_MIXED: "0",
  INTEGRITY_BLOCKED_MS: "0",
  PAYMENT_RAIL_SIMULATOR_CONTRACT: "synthetic-no-dedup-v1",
  INTEGRITY_RATE_UNIT_SECONDS: String(plan.timeUnitSeconds),
  INTEGRITY_LOAD_WARMUP_SECONDS: String(plan.warmupSeconds),
  INTEGRITY_LOAD_DRAIN_SECONDS: String(plan.drainSeconds)
};

function execute(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, logPath?: string) {
  const log = logPath ? openSync(logPath, "a") : undefined;
  try {
    const result = spawnSync(command, args, { cwd, env, stdio: log === undefined ? "inherit" : ["ignore", log, log] });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, logPath ?? "Load run failed");
  } finally {
    if (log !== undefined) closeSync(log);
  }
}

function runVariant(variant: Variant, pair: number) {
  const cwd = phases[variant === "A" ? 0 : 1]!;
  const database = new URL(fixture);
  const pairDirectory = join(output, String(pair));
  const original = join(pairDirectory, variant);
  const receipt = join(pairDirectory, variant + ".selection");
  const readSummary = (directory: string) =>
    summarySchema.parse(JSON.parse(readFileSync(join(directory, "summary.json"), "utf8")));
  if (resume && existsSync(receipt)) {
    const selection = readFileSync(receipt, "utf8").trim();
    assert.match(selection, new RegExp(`^${variant}-[a-f0-9]{8}$`));
    return readSummary(join(pairDirectory, selection));
  }
  if (resume && existsSync(join(original, "summary.json"))) return readSummary(original);
  const retry = resume && existsSync(original) ? randomBytes(4).toString("hex") : null;
  const name = retry ? variant + "-" + retry : variant;
  const databaseName = `integrity_${plan.initialCohort}_${pair}_${variant.toLowerCase()}${retry ? "_" + retry : ""}`;
  database.pathname = "/" + databaseName;
  const destination = join(pairDirectory, name);
  mkdirSync(destination, { recursive: true });
  const env = { ...sharedEnvironment, DATABASE_URL: database.href, INTEGRITY_DATABASE_URL: database.href };
  execute(process.env.INTEGRITY_CREATEDB ?? "createdb", [
    "-h", fixture.hostname, "-p", fixture.port || "5432", "-U", decodeURIComponent(fixture.username), databaseName
  ], cwd, libpqLoopback(decodeURIComponent(database.password), env), join(destination, "fixture.log"));
  execute(process.execPath, [join(cwd, "node_modules/prisma/build/index.js"), "migrate", "deploy"],
    cwd, env, join(destination, "migration.log"));
  execute(process.execPath, [
    "--import", "tsx", join(candidate, "scripts/payment-integrity/run-load.ts"),
    variant, String(plan.rate), String(plan.measurementSeconds), destination
  ], candidate, env, join(destination, "runner.log"));
  const summary = readSummary(destination);
  if (retry) writeFileSync(receipt, name + "\n", { flag: "wx" });
  return summary;
}

mkdirSync(output, { recursive: true });
const savedDesign = join(output, "design.json");
if (resume) assert.deepEqual(readFileSync(savedDesign), planBuffer, "Resumed run must preserve the frozen design");
else writeFileSync(savedDesign, planBuffer, { flag: "wx" });
const planSha256 = createHash("sha256").update(planBuffer).digest("hex");
const pairs: Pair[] = [];
for (let pair = 1; pair <= plan.pairs; pair++) {
  const order: Variant[] = pair % 2 ? ["A", "B"] : ["B", "A"];
  const rows = order.map((variant) => runVariant(variant, pair));
  const [a, b] = rows[0]?.variant === "A" ? rows : [...rows].reverse();
  assert.ok(a && b);
  pairs.push({
    pair, order, a, b,
    commitP99Ratio: a.commitP99Ms && b.commitP99Ms !== null ? b.commitP99Ms / a.commitP99Ms : null,
    clean: rows.every((row) => row.dropped === 0 && row.rejectedResponses === 0 &&
      row.drainError === null && row.pendingAtDeadline === 0 && row.measuredCommitted === row.measuredIterations &&
      row.providerAttempts === row.providerAcceptances && row.providerAcceptances === row.numberCommitted)
  });
  console.log(JSON.stringify(pairs.at(-1)));
}
const samples = {
  A: pairs.reduce((sum, pair) => sum + pair.a.measuredCommitted, 0),
  B: pairs.reduce((sum, pair) => sum + pair.b.measuredCommitted, 0)
};
const minimum = plan.minimumP99SamplesPerVariant;
const samplesSufficient = pairs.every(({ a, b }) =>
  a.measuredCommitted >= minimum && b.measuredCommitted >= minimum);
const clean = pairs.every((pair) => pair.clean);
const p99WithinBudget = pairs.every((pair) => pair.commitP99Ratio !== null
  && pair.commitP99Ratio <= plan.maximumCommitP99Ratio
  && pair.b.commitP99Ms !== null && pair.b.commitP99Ms <= plan.maximumCommitP99Ms);
const values = (name: "a" | "b", field: "commitP99Ms" | "httpP99Ms") => {
  const metrics = pairs.flatMap((pair) => pair[name][field] === null ? [] : [pair[name][field]]);
  return metrics.length ? { minimum: Math.min(...metrics), maximum: Math.max(...metrics) } : null;
};
writeFileSync(join(output, "report.json"), JSON.stringify({
  planSha256, samples, samplesSufficient, sampleScope: "pair", clean,
  latencyGate: clean && samplesSufficient ? (p99WithinBudget ? "met" : "not_met") : "inconclusive",
  A: { commitP99Ms: values("a", "commitP99Ms"), httpP99Ms: values("a", "httpP99Ms") },
  B: { commitP99Ms: values("b", "commitP99Ms"), httpP99Ms: values("b", "httpP99Ms") }, pairs
}, null, 2) + "\n", { flag: "wx" });
