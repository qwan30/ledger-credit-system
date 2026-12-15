import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";

const count = z.number().int().nonnegative();
const variantSchema = z.enum(["A", "B"]);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const latency = z.number().finite().nonnegative().nullable();
const designSchema = z.object({
  pairs: count.min(5), rate: count.positive(), timeUnitSeconds: count.positive(), warmupSeconds: count,
  measurementSeconds: count.positive(), drainSeconds: count.positive(),
  initialCohort: z.string().regex(/^[a-z0-9_]+$/), calibrationEvidence: z.string().min(1),
  maximumCommitP99Ratio: z.number().finite().positive(), maximumCommitP99Ms: z.number().finite().positive(),
  minimumP99SamplesPerVariant: count.min(100)
});
const configSchema = z.object({
  contract: z.literal("synthetic-no-dedup-v1").optional(),
  blockedMs: z.literal(0).optional(),
  variant: variantSchema, cohort: z.literal("workload"), rate: count.positive(), timeUnitSeconds: count.positive(),
  duration: count.positive(), warmupSeconds: count, drainSeconds: count.positive(), provider: z.enum(["simulator", "synthetic"]),
  pathHash: hash, database: z.string(), mixedOrderId: z.null(),
  accountId: z.string().uuid(), postgres: z.string().min(1), node: z.string().min(1), cpu: z.string().trim().min(1),
  logicalCpus: count.positive(), memoryBytes: count.positive(), baseRevision: z.string().regex(/^[a-f0-9]{40}$/),
  vus: count.positive(), maxVus: count.positive(), k6Version: z.string().min(1).optional()
});
const summarySchema = z.object({
  variant: variantSchema, ratePerSecond: z.number().finite().positive(), scheduledMeasured: z.number().finite().positive(),
  iterations: count, measuredIterations: count, dropped: count, rejectedResponses: count,
  numberCommitted: count, measuredCommitted: count, settledCount: count, pendingAtDeadline: count,
  providerAttempts: count, providerAcceptances: count, drainError: z.string().nullable(), mixed: z.null(),
  commitP95Ms: latency, commitP99Ms: latency, httpP95Ms: latency, httpP99Ms: latency
});
const commitSchema = z.object({ key: z.string().min(1), id: z.string().uuid(), elapsedMs: z.number().finite().nonnegative() });
const metricSchema = z.object({ count: count.optional(), "p(95)": latency.optional(), "p(99)": latency.optional() });
const generatorSchema = z.object({ metrics: z.record(metricSchema) });
const verdictSchema = z.enum(["met", "not_met", "inconclusive"]);
const recordedArmSchema = summarySchema.extend({ mixed: z.null().default(null) });
const reportSchema = z.object({
  planSha256: hash, samples: z.object({ A: count, B: count }), clean: z.boolean(), samplesSufficient: z.boolean(),
  latencyGate: verdictSchema, sampleScope: z.literal("pair").optional(),
  pairs: z.array(z.object({ pair: count.positive(), order: z.array(variantSchema).length(2),
    a: recordedArmSchema, b: recordedArmSchema, clean: z.boolean(), commitP99Ratio: latency }))
});

type Variant = z.infer<typeof variantSchema>;
type Design = z.infer<typeof designSchema>;

const variants = ["A", "B"] as const;

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
}

function commitStats(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  const rank = (p: number) => Math.ceil(p * sorted.length);
  return { samples: sorted.length, p95Ms: sorted[rank(0.95) - 1] ?? null, p99Ms: sorted[rank(0.99) - 1] ?? null,
    observationsAboveP99Rank: sorted.length - rank(0.99) };
}

function readArm(root: string, design: Design, pair: number, variant: Variant) {
  const directory = join(root, String(pair));
  const receipt = join(directory, variant + ".selection");
  const hasReceipt = existsSync(receipt);
  const selection = hasReceipt ? readFileSync(receipt, "utf8").trim() : variant;
  const label = `${pair}/${selection}`;
  if (hasReceipt) assert.match(selection, new RegExp(`^${variant}-[a-f0-9]{8}$`), `Invalid retry receipt at ${pair}/${variant}`);
  const armPath = join(directory, selection);
  const summaryPath = join(armPath, "summary.json");
  if (!existsSync(summaryPath)) {
    assert.ok(!hasReceipt, `Selected retry is missing its summary at ${label}`);
    return null;
  }

  const summary = summarySchema.parse(readJson(summaryPath));
  const config = configSchema.parse(readJson(join(armPath, "config.json")));
  assert.equal(summary.variant, variant, `Summary variant at ${label}`);
  assert.equal(config.variant, variant, `Config variant at ${label}`);
  assert.deepEqual([config.rate, config.timeUnitSeconds, config.duration, config.warmupSeconds, config.drainSeconds],
    [design.rate, design.timeUnitSeconds, design.measurementSeconds, design.warmupSeconds, design.drainSeconds], `Frozen workload at ${label}`);
  assert.equal(config.provider, variant === "A" ? "simulator" : "synthetic", `Provider at ${label}`);
  const retry = hasReceipt ? "_" + selection.slice(2) : "";
  assert.equal(config.database, `integrity_${design.initialCohort}_${pair}_${variant.toLowerCase()}${retry}`, `Fixture database at ${label}`);
  assert.equal(config.vus, Math.max(5, Math.ceil(design.rate / 2)), `Preallocated VUs at ${label}`);
  assert.equal(config.maxVus, Math.max(10, design.rate * 2), `Maximum VUs at ${label}`);
  assert.equal(summary.ratePerSecond, design.rate / design.timeUnitSeconds, `Offered rate at ${label}`);
  assert.equal(summary.scheduledMeasured, design.rate * design.measurementSeconds / design.timeUnitSeconds, `Scheduled load at ${label}`);

  const { metrics } = generatorSchema.parse(readJson(join(armPath, "k6-summary.json")));
  const http = metrics["http_req_duration{scenario:transfers}"];
  assert.equal(metrics.iterations?.count, summary.iterations, `k6 iterations at ${label}`);
  assert.equal(metrics.transfer_iterations_measured?.count ?? 0, summary.measuredIterations, `Measured iterations at ${label}`);
  assert.equal(metrics.dropped_iterations?.count ?? 0, summary.dropped, `Dropped iterations at ${label}`);
  assert.equal(metrics.transfer_responses_rejected?.count ?? 0, summary.rejectedResponses, `Rejected responses at ${label}`);
  assert.equal(http?.count ?? 0, summary.measuredIterations, `HTTP measurements at ${label}`);
  assert.deepEqual([http?.["p(95)"] ?? null, http?.["p(99)"] ?? null], [summary.httpP95Ms, summary.httpP99Ms], `HTTP latency at ${label}`);

  const commits = readFileSync(join(armPath, "commits.jsonl"), "utf8").split(/\r?\n/).filter(Boolean)
    .map((line) => commitSchema.parse(JSON.parse(line)));
  assert.equal(commits.length, summary.numberCommitted, `Raw commits at ${label}`);
  assert.equal(new Set(commits.map(({ key }) => key)).size, commits.length, `Duplicate commit key at ${label}`);
  assert.equal(new Set(commits.map(({ id }) => id)).size, commits.length, `Duplicate commit ID at ${label}`);
  const samples = commits.filter(({ key }) => {
    assert.match(key, new RegExp(`^(?:warmup|${config.cohort})-\\d+$`), `Commit outside declared cohorts at ${label}`);
    return key.startsWith(config.cohort + "-");
  }).map(({ elapsedMs }) => elapsedMs);
  const raw = commitStats(samples);
  assert.equal(raw.samples, summary.measuredCommitted, `Measured commits at ${label}`);
  assert.deepEqual([raw.p95Ms, raw.p99Ms], [summary.commitP95Ms, summary.commitP99Ms], `Raw commit latency at ${label}`);
  const clean = summary.dropped === 0 && summary.rejectedResponses === 0 && summary.pendingAtDeadline === 0
    && summary.drainError === null && summary.settledCount === summary.numberCommitted
    && summary.measuredCommitted === summary.measuredIterations && summary.providerAttempts === summary.providerAcceptances
    && summary.providerAcceptances === summary.numberCommitted;
  return { variant, selection, config, summary, samples, raw, clean };
}

function main() {
  const root = resolve(z.string().min(1).parse(process.argv[2]));
  const designBuffer = readFileSync(join(root, "design.json"));
  const design = designSchema.parse(JSON.parse(designBuffer.toString("utf8").replace(/^\uFEFF/, "")));
  const planSha256 = createHash("sha256").update(designBuffer).digest("hex");
  const arms = Array.from({ length: design.pairs }, (_, index) => {
    const pair = index + 1;
    return { pair, a: readArm(root, design, pair, "A"), b: readArm(root, design, pair, "B") };
  });
  const observed = arms.flatMap(({ a, b }) => [a, b].filter((arm) => arm !== null));
  const environment = observed.map(({ config: { postgres, node, cpu, logicalCpus, memoryBytes, baseRevision, k6Version } }) =>
    ({ postgres, node, cpu, logicalCpus, memoryBytes, baseRevision, k6Version: k6Version ?? null }));
  for (const entry of environment) assert.deepEqual(entry, environment[0], "Recorded environments drifted across arms");
  const fingerprints = Object.fromEntries(variants.map((variant) => {
    const hashes = new Set(observed.filter((arm) => arm.variant === variant).map(({ config }) => config.pathHash));
    assert.ok(hashes.size <= 1, `Variant ${variant} fingerprint drifted across runs`);
    return [variant, [...hashes][0] ?? null] as const;
  }));
  const completed = arms.flatMap(({ pair, a, b }) => a && b ? [{
    pair, order: pair % 2 ? ["A", "B"] : ["B", "A"], a, b,
    ratio: a.raw.p99Ms && b.raw.p99Ms !== null ? b.raw.p99Ms / a.raw.p99Ms : null,
    clean: a.clean && b.clean
  }] : []);
  const complete = completed.length === design.pairs;
  const pooled = {
    A: commitStats(completed.flatMap(({ a }) => a.samples)), B: commitStats(completed.flatMap(({ b }) => b.samples))
  };
  const samples = { A: pooled.A.samples, B: pooled.B.samples };
  const minimum = design.minimumP99SamplesPerVariant;
  const runnerPath = join(root, "report.json");
  const report = existsSync(runnerPath) ? reportSchema.parse(readJson(runnerPath)) : undefined;
  const samplesSufficient = report && !report.sampleScope
    ? samples.A >= minimum && samples.B >= minimum
    : complete && completed.every(({ a, b }) => a.samples.length >= minimum && b.samples.length >= minimum);
  const clean = complete && completed.every((pair) => pair.clean);
  const p99WithinBudget = completed.every(({ ratio, b }) => ratio !== null && ratio <= design.maximumCommitP99Ratio
    && b.raw.p99Ms !== null && b.raw.p99Ms <= design.maximumCommitP99Ms);
  const predeclaredVerdict = clean && samplesSufficient ? (p99WithinBudget ? "met" : "not_met") : "inconclusive";
  const everyPairHasTailSamples = complete && completed.every(({ a, b }) =>
    a.raw.observationsAboveP99Rank > 0 && b.raw.observationsAboveP99Rank > 0);

  let runnerReportVerified = false;
  if (report) {
    assert.ok(complete, "Runner report exists for incomplete pair evidence");
    assert.deepEqual({ planSha256: report.planSha256, samples: report.samples, clean: report.clean,
      samplesSufficient: report.samplesSufficient, latencyGate: report.latencyGate },
    { planSha256, samples, clean, samplesSufficient, latencyGate: predeclaredVerdict }, "Persisted gate disagrees with raw pair results");
    assert.deepEqual(report.pairs, completed.map(({ pair, order, a, b, ratio, clean }) =>
      ({ pair, order, a: a.summary, b: b.summary, clean, commitP99Ratio: ratio })), "Persisted pairs disagree with selected arm artifacts");
    runnerReportVerified = true;
  }

  const reportArm = ({ selection, raw, summary, clean }: NonNullable<ReturnType<typeof readArm>>) => ({
    selection, commit: raw, httpP95Ms: summary.httpP95Ms, httpP99Ms: summary.httpP99Ms,
    offeredIterations: summary.measuredIterations, scheduledMeasured: summary.scheduledMeasured,
    dropped: summary.dropped, rejectedResponses: summary.rejectedResponses, pendingAtDeadline: summary.pendingAtDeadline,
    clean, p99Use: raw.observationsAboveP99Rank > 0 ? "sample_estimate" : "descriptive_maximum"
  });
  console.log(JSON.stringify({
    planSha256, frozenDesign: design, observedEnvironment: environment[0] ?? null, fingerprints, runnerReportVerified,
    predeclaredGate: { verdict: predeclaredVerdict, samplesSufficient, clean },
    latencyEvidence: everyPairHasTailSamples ? predeclaredVerdict : "inconclusive",
    completePairs: completed.length, pooledCommit: pooled,
    pairs: arms.map(({ pair, a, b }) => ({ pair, plannedOrder: pair % 2 ? ["A", "B"] : ["B", "A"],
      a: a && reportArm(a), b: b && reportArm(b), commitP99Ratio: completed.find((entry) => entry.pair === pair)?.ratio ?? null })),
    limits: [
      "Commit quantiles use nearest rank. Pooling combines measured commits from completed pairs and can conceal between-pair variation.",
      "An arm with fewer than 100 measured commits has no observation above its p99 rank. Its p99 is the observed maximum.",
      "Recorded Node, PostgreSQL, CPU metadata and source fingerprints are compared. Fingerprints cover selected source files and the lockfile.",
      "Hardware isolation, background host activity, and k6 binary identity when its version is absent remain unverified."
    ]
  }, null, 2));
}

main();
