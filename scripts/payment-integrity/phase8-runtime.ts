import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { startApp } from "./process-harness";
import { postgresDrill } from "./phase8-postgres";

export type FixtureProcess = ReturnType<typeof startApp>;
export function phase8Runtime(output: string) {
  const root = process.cwd();
  const fixtureDir = resolve(output);
  mkdirSync(fixtureDir, { recursive: false });
  const postgres = postgresDrill(resolve(z.string().min(1).parse(process.env.INTEGRITY_PG_BIN)), fixtureDir);
  const callbackSecret = randomBytes(24).toString("hex");
  const railToken = randomBytes(24).toString("hex");
  const store = join(fixtureDir, "rail.jsonl");
  const processes = new Set<FixtureProcess>();
  const env = {
    ...process.env, NODE_ENV: "development", TSX_DISABLE_CACHE: "1", BUSINESS_TIMEZONE: "UTC",
    SUPPORTED_CURRENCIES: "USD,VND", CLOSE_WINDOW_CRON: "0 0 * * *", RATE_LIMIT_MAX: "5000",
    EXTERNAL_RAIL_CALLBACK_SECRET: callbackSecret, EXTERNAL_RAIL_RECONCILIATION_MIN_AGE_SECONDS: "1",
    PAYMENT_RAIL_SIMULATOR_CONTRACT: "synthetic-no-dedup-v1"
  };
  const serialize = (value: unknown) => JSON.stringify(value, (_, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item);
  const log = (event: string, evidence: object) =>
    appendFileSync(join(fixtureDir, "timeline.jsonl"), serialize({ at: new Date().toISOString(), event, ...evidence }) + "\n");
  const save = (name: string, data: unknown) => writeFileSync(join(fixtureDir, name + ".json"), serialize(data) + "\n");

  return {
    root, postgres, callbackSecret, railToken, store, log, save,
    migrate(databaseUrl: string, runtime = root) {
      execFileSync(process.execPath, [join(runtime, "node_modules/prisma/build/index.js"), "migrate", "deploy"], {
        cwd: runtime, env: { ...env, DATABASE_URL: databaseUrl }, stdio: "inherit", timeout: 90_000, windowsHide: true
      });
    },
    async rail() {
      const rail = startApp(root, { ...env, RAIL_SIMULATOR_TOKEN: railToken, RAIL_SIMULATOR_STORE: store },
        join(fixtureDir, "rail-process.log"), "rail-child.ts");
      processes.add(rail);
      return (await rail.wait("ready")).origin;
    },
    async app(name: string, databaseUrl: string, rail: string, input: {
      baseline?: string; pauseDispatch?: boolean; pauseInbox?: boolean; barrier?: string;
    } = {}) {
      const process = startApp(input.baseline ?? root, {
        ...env, DATABASE_URL: databaseUrl, PAYMENT_RAIL_SIMULATOR_URL: rail, PAYMENT_RAIL_SIMULATOR_TOKEN: railToken,
        PAYMENT_DISPATCH_PAUSED: input.pauseDispatch ? "true" : "false",
        INTEGRITY_VARIANT: input.baseline ? "A" : "B", EXTERNAL_RAIL_DEFAULT_PROVIDER: input.baseline ? "simulator" : "synthetic",
        INTEGRITY_BARRIER_KEY: input.barrier, INTEGRITY_BARRIER_BOUNDARY: "after-commit",
        INTEGRITY_PAUSE_DISPATCH: "0", INTEGRITY_PAUSE_INBOX: input.pauseInbox ? "1" : "0"
      }, join(fixtureDir, name + ".log"));
      processes.add(process);
      const { origin } = await process.wait("ready");
      assert((await fetch(new URL("/api/v1/health/ready", origin))).ok);
      log("app-ready", { name, pid: process.pid, pauseDispatch: input.pauseDispatch ?? false, baseline: !!input.baseline });
      return { process, origin };
    },
    async stop(process: FixtureProcess) {
      const result = await process.kill();
      processes.delete(process);
      assert.equal(result.signal, "SIGKILL");
      log("app-stopped", { pid: process.pid, reason: result.signal });
    },
    async close() {
      try { await Promise.all([...processes].map((process) => process.kill())); }
      finally { postgres.close(); }
    }
  };
}
