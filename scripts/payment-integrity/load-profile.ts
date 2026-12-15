import { execFile } from "node:child_process";
import { appendFileSync } from "node:fs";
import { promisify } from "node:util";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

const execute = promisify(execFile);
type Processes = Record<"api" | "rail" | "k6", number>;

async function processUsage(processes: Processes): Promise<unknown[]> {
  const pids = Object.values(processes).join(",");
  if (process.platform === "win32") {
    const command = `Get-Process -Id ${pids} -ErrorAction SilentlyContinue | Select-Object Id, CPU, WorkingSet64 | ConvertTo-Json -Compress`;
    const { stdout } = await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command],
      { timeout: 4_000, windowsHide: true });
    const usage = z.object({ Id: z.number().int(), CPU: z.number().nullable(), WorkingSet64: z.number() });
    const value: unknown = stdout.trim() ? JSON.parse(stdout) : [];
    return z.array(usage).parse(Array.isArray(value) ? value : [value]);
  }
  const { stdout } = await execute("ps", ["-p", pids, "-o", "pid=,time=,rss="], { timeout: 4_000 });
  return stdout.trim().split("\n").filter(Boolean).map((row) => {
    const [pid, cpuTime, rssKiB] = row.trim().split(/\s+/);
    return { pid: Number(pid), cpuTime, workingSetBytes: Number(rssKiB) * 1024 };
  });
}

async function counters(prisma: PrismaClient) {
  const [database, wal, io, waits, blocked, queues, dispatch] = await Promise.all([
    prisma.$queryRaw`SELECT xact_commit, xact_rollback, blks_read, blks_hit, temp_bytes, deadlocks,
      blk_read_time, blk_write_time FROM pg_stat_database WHERE datname = current_database()`,
    prisma.$queryRaw`SELECT wal_records, wal_fpi, wal_bytes::text, wal_write_time, wal_sync_time FROM pg_stat_wal`,
    prisma.$queryRaw`SELECT backend_type, object, context, reads, writes, fsyncs, read_time, write_time, fsync_time
      FROM pg_stat_io WHERE backend_type IN ('client backend', 'checkpointer', 'background writer')`,
    prisma.$queryRaw`SELECT application_name, state, wait_event_type, wait_event, COUNT(*) AS sessions
      FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()
      GROUP BY application_name, state, wait_event_type, wait_event`,
    prisma.$queryRaw`SELECT locktype, mode, COUNT(*) AS waiting FROM pg_locks WHERE NOT granted AND pid IN
      (SELECT pid FROM pg_stat_activity WHERE datname = current_database()) GROUP BY locktype, mode`,
    prisma.$queryRaw`SELECT name, state::text AS state, COUNT(*) AS jobs,
      (EXTRACT(EPOCH FROM (now() - MIN(start_after))) * 1000)::bigint AS oldest_eligible_ms
      FROM pgboss.job WHERE state IN ('active','created','retry') AND start_after <= now()
      GROUP BY name, state`,
    prisma.$queryRaw<Array<{ present: boolean }>>`SELECT to_regclass('payment_dispatch') IS NOT NULL AS present`
  ]);
  const outbox = dispatch[0]?.present ? await prisma.$queryRaw`
    SELECT kind, status, COUNT(*) AS intents,
      (EXTRACT(EPOCH FROM (now() - MIN("nextActionAt"))) * 1000)::bigint AS oldest_eligible_ms
    FROM payment_dispatch WHERE status IN ('READY','SENDING','UNKNOWN','ACKNOWLEDGED') AND "nextActionAt" <= now()
    GROUP BY kind, status` : null;
  return { database, wal, io, waits, blocked, queues, outbox };
}

export function startLoadProfile(prisma: PrismaClient, processes: Processes, file: string) {
  const write = (record: object) => appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...record },
    (_, value: unknown) => typeof value === "bigint" ? value.toString() : value) + "\n");
  write({ processes, scope: { walAndIo: "cluster", activityAndQueues: "fixture database" } });
  let pending: Promise<void> | undefined;
  const sample = () => {
    const started = performance.now();
    const ping = prisma.$queryRaw`SELECT 1`.then(() => performance.now() - started);
    pending ??= Promise.allSettled([counters(prisma), processUsage(processes), ping]).then(([postgres, usage, probe]) => {
      write({ postgres: postgres.status === "fulfilled" ? postgres.value : { error: String(postgres.reason) },
        cpuAndMemory: usage.status === "fulfilled" ? usage.value : { error: String(usage.reason) },
        observerPooledQueryMs: probe.status === "fulfilled" ? probe.value : null });
    }).finally(() => { pending = undefined; });
  };
  sample();
  const timer = setInterval(() => { if (!pending) sample(); }, 2_000);
  return async () => {
    clearInterval(timer);
    await pending;
  };
}
