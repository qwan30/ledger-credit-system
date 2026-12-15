import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { createServer, request } from "node:http";
import { join } from "node:path";

export async function startFaultIngress(observe: {
  offer: (key: string, backendReady: boolean) => void;
  result: (key: string, status: number | null) => void;
}) {
  let backend: URL | undefined;
  const server = createServer((incoming, outgoing) => {
    const reject = () => {
      if (outgoing.headersSent) outgoing.destroy();
      else outgoing.writeHead(503).end();
    };
    const key = incoming.headers["idempotency-key"];
    if (typeof key === "string") {
      observe.offer(key, backend !== undefined);
      outgoing.once("finish", () => observe.result(key, outgoing.statusCode));
      outgoing.once("close", () => {
        if (!outgoing.writableFinished) observe.result(key, null);
      });
    }
    if (!backend) {
      incoming.resume();
      reject();
      return;
    }
    const upstream = request({
      hostname: backend.hostname,
      port: backend.port,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: backend.host }
    }, (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.on("error", reject);
      response.pipe(outgoing);
    });
    upstream.on("error", reject);
    outgoing.on("close", () => upstream.destroy());
    incoming.pipe(upstream);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    routeTo(origin?: string) { backend = origin ? new URL(origin) : undefined; },
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    })
  };
}

export function startBackgroundLoad(options: {
  k6: string; cwd: string; output: string; config: string; token: string;
}) {
  const log = openSync(join(options.output, "k6.log"), "wx");
  const child = (() => {
    try {
      return spawn(options.k6, ["run", "--no-color", "--summary-export", join(options.output, "k6-summary.json"),
        "--out", "csv=" + join(options.output, "samples.csv"), join(options.cwd, "scripts/payment-integrity/open-arrival.js")], {
        env: { ...process.env, INTEGRITY_K6_CONFIG: options.config, INTEGRITY_CUSTOMER_TOKEN: options.token },
        stdio: ["ignore", log, log]
      });
    } finally {
      closeSync(log);
    }
  })();
  const exited = new Promise<{ code: number | null; endedAtMs: number; error?: string }>((resolve) => {
    child.once("error", (error) => resolve({ code: null, endedAtMs: Date.now(), error: error.message }));
    child.once("close", (code) => resolve({ code, endedAtMs: Date.now() }));
  });
  return {
    exited,
    stop() {
      if (child.pid && child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      return exited;
    }
  };
}
