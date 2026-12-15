import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, closeSync, mkdirSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { libpqLoopback } from "./libpq-loopback";
import { until } from "./process-harness";

const windows = process.platform === "win32";
const tool = (bin: string, name: string) => join(bin, name + (windows ? ".exe" : ""));

export function pg(bin: string, name: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  return execFileSync(tool(bin, name), args, { env, encoding: "utf8", timeout: 90_000, windowsHide: true }).trim();
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address !== "string");
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

export function postgresDrill(bin: string, directory: string) {
  const primary = join(directory, "cluster-primary");
  const restored = join(directory, "cluster-restored");
  const archive = join(directory, "wal-archive");
  const password = randomBytes(24).toString("hex");
  const dbName = "integrity_phase8";
  const children = new Map<string, ChildProcess>();
  const env = libpqLoopback(password);
  const shellCommand = (from: string, to: string) => windows
    ? `copy /Y /B "${from}" "${to}" > NUL`
    : `cp "${from}" "${to}"`;
  // These paths are interpolated in a PostgreSQL archive shell command.
  assert.match(archive, /^[a-zA-Z0-9_.:\\/ -]+$/);
  const fullArchive = (file: string) => join(archive, file);
  const configCommand = (from: string, to: string) => shellCommand(from, to).replaceAll("\\", "\\\\");

  const start = async (cluster: string, db: string) => {
    const port = await freePort();
    const fd = openSync(join(directory, cluster === primary ? "postgres-primary.log" : "postgres-recovered.log"), "a");
    try {
      const child = spawn(tool(bin, "postgres"), ["-D", cluster, "-h", "127.0.0.1", "-p", String(port)], {
        stdio: ["ignore", fd, fd], windowsHide: true
      });
      child.on("error", (error) => appendFileSync(join(directory, "postgres-start-errors.log"), error.message + "\n"));
      children.set(cluster, child);
    } finally {
      closeSync(fd);
    }
    const args = ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres"];
    const client = ["-X", "-q", "-t", "-A"];
    await until(() => {
      try {
        pg(bin, "pg_isready", [...args, "-q"], env);
        return Promise.resolve(true);
      } catch {
        const running = children.get(cluster);
        if (running?.exitCode !== null && running?.exitCode !== undefined) {
          throw new Error(`PostgreSQL exited with ${running.exitCode}. See ${directory}`);
        }
        return Promise.resolve(false);
      }
    }, Boolean, 60_000, "isolated PostgreSQL listener");
    return {
      url: `postgresql://postgres:${password}@127.0.0.1:${port}/${db}?schema=public`,
      create: () => pg(bin, "createdb", [...args, db], env),
      sql: (statement: string, database = db) => pg(bin, "psql", [...client, ...args, "-d", database, "-v", "ON_ERROR_STOP=1", "-c", statement], env),
      backup: () => pg(bin, "pg_basebackup", [...args, "-D", restored, "-Fp", "-Xs", "-c", "fast"], env)
    };
  };
  const stop = (cluster: string) => {
    const child = children.get(cluster);
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    pg(bin, "pg_ctl", ["-D", cluster, "-w", "-t", "15", "stop", "-m", "fast"], env);
  };

  return {
    async initialize() {
      mkdirSync(archive);
      const passfile = join(directory, "initdb-password");
      writeFileSync(passfile, password + "\n", { flag: "wx" });
      try {
        pg(bin, "initdb", ["-D", primary, "-U", "postgres", "--auth=scram-sha-256",
          "--pwfile", passfile, "--encoding=UTF8", "--locale=C", "--wal-segsize=1"], env);
      } finally {
        unlinkSync(passfile);
      }
      appendFileSync(join(primary, "postgresql.conf"), `\nshared_buffers = '48MB'
max_connections = 32
wal_level = replica
archive_mode = on
archive_command = '${configCommand("%p", fullArchive("%f"))}'
`);
      const cluster = await start(primary, dbName);
      cluster.create();
      return cluster;
    },
    async recover(target: string) {
      assert.match(target, /^[a-z][a-z0-9_]{0,40}$/);
      appendFileSync(join(restored, "postgresql.conf"), `\narchive_mode = off
restore_command = '${configCommand(fullArchive("%f"), "%p")}'
recovery_target_name = '${target}'
recovery_target_action = promote
`);
      writeFileSync(join(restored, "recovery.signal"), "", { flag: "wx" });
      return start(restored, dbName);
    },
    stopPrimary: () => stop(primary),
    close: () => {
      try { stop(restored); } finally { stop(primary); }
    }
  };
}
