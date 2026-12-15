import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { libpqLoopback } from "./libpq-loopback";
import { duplicateBalancedJournalAtCommit, omitOutboxAtCommit } from "./oracle-mutations";
import { transferAmount } from "./transfer-oracle";

const barrierSchema = z.object({
  event: z.literal("barrier-confirmed"),
  boundary: z.literal("after-commit"),
  id: z.string().uuid(),
  evidence: z.object({
    balance: z.string(),
    transfer: z.object({ status: z.literal("PENDING_EXTERNAL") }),
    jobs: z.array(z.unknown()).length(0),
    dispatch: z.array(z.object({ status: z.literal("READY") })),
    provider: z.object({ acceptanceCount: z.literal(0), attemptCount: z.literal(0) }),
    journals: z.array(z.object({
      sourceOperationType: z.literal("INTERBANK_TRANSFER_INITIATED"),
      postings: z.array(z.object({ direction: z.enum(["DEBIT", "CREDIT"]), amountMinor: z.string() })).length(2)
    }))
  })
});
type BarrierEvidence = z.infer<typeof barrierSchema>["evidence"];
type Cohort = "control" | "outbox-omitted" | "journal-duplicated";

function spawn(command: string, args: string[], env: NodeJS.ProcessEnv, logFile: string) {
  const result = spawnSync(command, args, { env, encoding: "utf8", timeout: 180_000, windowsHide: true });
  if (result.error) throw result.error;
  const output = (result.stdout ?? "") + (result.stderr ?? "");
  writeFileSync(logFile, output);
  assert.equal(result.signal, null);
  return { status: result.status, output };
}

function assertBalanced(evidence: BarrierEvidence): void {
  const amountMinor = transferAmount.toString();
  for (const { postings } of evidence.journals) {
    assert.deepEqual(postings.map((posting) => posting.direction).sort(), ["CREDIT", "DEBIT"]);
    assert.deepEqual(postings.map((posting) => posting.amountMinor), [amountMinor, amountMinor]);
  }
}

async function runCohort(base: URL, cohort: Cohort, output: string) {
  const id = "integrity_mutation_" + randomBytes(6).toString("hex");
  const url = new URL(base);
  url.pathname = "/" + id;
  const directory = join(output, cohort);
  mkdirSync(directory);
  const env = {
    ...process.env, DATABASE_URL: url.href, INTEGRITY_DATABASE_URL: url.href
  };
  const create = spawn(process.env.INTEGRITY_CREATEDB ?? "createdb",
    ["-h", url.hostname, "-p", url.port || "5432", "-U", decodeURIComponent(url.username), id],
    libpqLoopback(decodeURIComponent(url.password), env), join(directory, "createdb.log"));
  assert.equal(create.status, 0, create.output);
  const migrate = spawn(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    env, join(directory, "migrate.log"));
  assert.equal(migrate.status, 0, migrate.output);
  if (cohort !== "control") {
    const prisma = new PrismaClient({ datasourceUrl: url.href });
    try {
      if (cohort === "outbox-omitted") await omitOutboxAtCommit(prisma);
      else await duplicateBalancedJournalAtCommit(prisma);
    } finally {
      await prisma.$disconnect();
    }
  }
  const result = spawn(process.execPath, ["--import", "tsx", "scripts/payment-integrity/run-crash.ts",
    "B", "after-commit-silent", directory], env, join(directory, "oracle.log"));
  const timeline = readFileSync(join(directory, "timeline.jsonl"), "utf8").trim().split("\n")
    .map((line) => barrierSchema.safeParse(JSON.parse(line)));
  const barrier = timeline.find((entry) => entry.success);
  assert.ok(barrier?.success, "Expected durable post-commit evidence from the regular crash runner");
  const { evidence } = barrier.data;
  assertBalanced(evidence);
  assert.equal(evidence.journals.length, cohort === "journal-duplicated" ? 2 : 1);
  assert.equal(evidence.dispatch.length, cohort === "outbox-omitted" ? 0 : 1);
  if (cohort === "control") {
    assert.equal(result.status, 0, result.output);
    const settled = z.object({ afterRestart: z.literal("SETTLED"), providerAcceptances: z.literal(1) });
    settled.parse(JSON.parse(readFileSync(join(directory, "summary.json"), "utf8")));
  } else {
    assert.equal(result.status, 1, result.output);
    if (cohort === "outbox-omitted") assert.match(result.output, /An initiated journal must have a durable, unsent dispatch job/);
    else assert.match(result.output, /AssertionError[\s\S]*?at assertLedger/);
  }
  return { cohort, id: barrier.data.id, dispatches: evidence.dispatch.length, journals: evidence.journals.length,
    debitMinor: (BigInt(evidence.journals.length) * transferAmount).toString(),
    creditMinor: (BigInt(evidence.journals.length) * transferAmount).toString(),
    balanceMinor: evidence.balance, oracleExit: result.status };
}

async function main(): Promise<void> {
  const base = new URL(z.string().url().parse(process.env.INTEGRITY_DATABASE_URL));
  assert.equal(base.protocol, "postgresql:");
  assert.equal(base.hostname, "127.0.0.1");
  assert.match(base.pathname, /^\/integrity_[a-z0-9_]+$/);
  const output = resolve(z.string().min(1).parse(process.argv[2]));
  mkdirSync(output, { recursive: true });
  const control = await runCohort(base, "control", output);
  const missing = await runCohort(base, "outbox-omitted", output);
  const duplicate = await runCohort(base, "journal-duplicated", output);
  assert.equal(missing.balanceMinor, control.balanceMinor);
  assert.equal(BigInt(duplicate.balanceMinor), BigInt(control.balanceMinor) - transferAmount);
  const report = { fixture: "synthetic", node: process.version, results: [control, missing, duplicate] };
  writeFileSync(join(output, "mutation-summary.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(report);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
