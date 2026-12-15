import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import fc from "fast-check";
import { z } from "zod";
import { libpqLoopback } from "./libpq-loopback";

const schedule = fc.constantFrom(
  "after-commit-retry", "after-commit-silent", "before-commit",
  "after-claim-before-admission", "after-inbox-before-apply", "lost-ack-dedup", "lost-ack-no-dedup"
);

const args = z.object({
  seed: z.coerce.number().int(),
  runs: z.coerce.number().int().min(1).max(100),
  directory: z.string().min(1),
  path: z.string().min(1).optional()
}).parse({ seed: process.argv[2], runs: process.argv[3], directory: process.argv[4], path: process.env.INTEGRITY_REPLAY_PATH });
const fixture = new URL(z.string().url().parse(process.env.INTEGRITY_DATABASE_URL));
assert.equal(fixture.protocol, "postgresql:");
assert.equal(fixture.hostname, "127.0.0.1");
assert.match(fixture.pathname, /^\/integrity_[a-z0-9_]+$/);
const output = resolve(args.directory);
mkdirSync(output, { recursive: true });
const run = randomBytes(5).toString("hex");
let index = 0;

function execute(command: string, commandArgs: string[], env: NodeJS.ProcessEnv) {
  const child = spawnSync(command, commandArgs, { env, stdio: "inherit", timeout: 600_000 });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, `Replay command failed with status ${child.status}`);
}

const property = fc.property(schedule, (scenario) => {
  const cohort = `integrity_seed_${run}_${++index}`;
  const database = new URL(fixture);
  database.pathname = "/" + cohort;
  const env = { ...process.env, DATABASE_URL: database.href, INTEGRITY_DATABASE_URL: database.href };
  execute(process.env.INTEGRITY_CREATEDB ?? "createdb", [
    "-h", fixture.hostname, "-p", fixture.port || "5432", "-U", decodeURIComponent(fixture.username), cohort
  ], libpqLoopback(decodeURIComponent(database.password), env));
  execute(process.execPath, [join(process.cwd(), "node_modules/prisma/build/index.js"), "migrate", "deploy"], env);
  execute(process.execPath, [
    "--import", "tsx", join(process.cwd(), "scripts/payment-integrity/run-crash.ts"), "B", scenario, join(output, cohort)
  ], env);
});
const result = fc.check(property, { seed: args.seed, numRuns: args.runs, ...(args.path ? { path: args.path } : {}) });
const manifest = {
  fixture: "synthetic", seed: result.seed, runs: result.numRuns, node: process.version,
  fastCheck: fc.__version, failed: result.failed, counterexample: result.counterexample, path: result.counterexamplePath
};
writeFileSync(join(output, `run-${run}.json`), JSON.stringify(manifest, null, 2) + "\n");
if (result.failed) {
  console.error(result.error);
  process.exitCode = 1;
}
