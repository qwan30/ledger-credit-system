import { createHash, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isAbsolute } from "node:path";
import { z } from "zod";

import {
  syntheticRailCommandSchema,
  syntheticRailCurrencySchema,
  syntheticRailReferenceSchema
} from "../../src/modules/payment-dispatch/synthetic-rail.protocol";
import { controlSchema, RailStore } from "./store";

const statementQuery = z.object({
  currency: syntheticRailCurrencySchema,
  startAt: z.string().datetime(),
  cutoffAt: z.string().datetime()
}).strict().refine(({ startAt, cutoffAt }) => Date.parse(startAt) < Date.parse(cutoffAt));

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function json(request: IncomingMessage): Promise<unknown> {
  let length = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request as AsyncIterable<Buffer>) {
    length += chunk.length;
    if (length > 16_384) throw new SyntaxError("Request body is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function authenticated(request: IncomingMessage, token: string): boolean {
  const actual = Buffer.from(request.headers.authorization ?? "");
  const expected = Buffer.from("Bearer " + token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function createRailSimulator(options: { port: number; storePath: string; token: string }) {
  if (!isAbsolute(options.storePath) || options.token.length < 16) {
    throw new Error("Synthetic rail needs an absolute store path and a bearer token of at least 16 characters.");
  }
  const store = new RailStore(options.storePath);
  let unhealthy = false;
  let admissionBlockedUntil = 0;
  const serve = async (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "GET" && url.pathname === "/ready") {
      return reply(response, unhealthy ? 503 : 200, { ready: !unhealthy });
    }
    if (!authenticated(request, options.token)) return reply(response, 401, { code: "unauthorized" });
    if (unhealthy) return reply(response, 503, { code: "provider_storage_unavailable" });
    if (request.method === "POST" && url.pathname === "/admission-window") {
      const window = z.object({ blockedMs: z.number().int().min(0).max(120_000) }).strict().safeParse(await json(request));
      if (!window.success) return reply(response, 422, { code: "invalid_admission_window" });
      admissionBlockedUntil = Date.now() + window.data.blockedMs;
      return reply(response, 200, { admissionBlockedUntil });
    }
    if (request.method === "POST" && url.pathname === "/commands") {
      const parsed = syntheticRailCommandSchema.safeParse(await json(request));
      if (!parsed.success) return reply(response, 422, { code: "invalid_command" });
      const command = parsed.data;
      const rateLimited = Date.now() < admissionBlockedUntil;
      store.recordAttempt(command.reference, rateLimited);
      if (rateLimited) return reply(response, 429, { code: "rate_limited" });
      while (store.getControl(command.reference).pauseBeforeAccept && !response.destroyed && !unhealthy) {
        await delay(20);
      }
      if (response.destroyed || unhealthy) return;
      if (command.acceptUntil && Date.parse(command.acceptUntil) < Date.now()) {
        return reply(response, 409, { code: "command_expired" });
      }
      const outcome = store.accept(command);
      if (!outcome) return reply(response, 409, { code: "reference_conflict" });
      while (store.getControl(command.reference).pauseAfterAccept && !response.destroyed && !unhealthy) {
        await delay(20);
      }
      if (response.destroyed || unhealthy) return;
      if (store.getControl(command.reference).dropResponseOnce) {
        store.updateControl(command.reference, { dropResponseOnce: false });
        response.destroy();
        return;
      }
      return reply(response, 200, outcome);
    }
    if (request.method === "GET" && url.pathname === "/statement") {
      const parsed = statementQuery.safeParse(Object.fromEntries(url.searchParams));
      if (!parsed.success) return reply(response, 422, { code: "invalid_statement_period" });
      const { currency, startAt, cutoffAt } = parsed.data;
      const rows = store.statement(currency, new Date(startAt), new Date(cutoffAt));
      const total = (key: "grossMinor" | "feeMinor" | "netMinor") =>
        rows.reduce((sum, row) => sum + BigInt(row[key]), 0n).toString();
      const checksum = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
      return reply(response, 200, {
        source: "synthetic-provider-acceptance-ledger", schemaVersion: "synthetic-statement-v1",
        currency, startAt, cutoffAt, rows, checksum,
        controlTotals: { rowCount: rows.length, grossMinor: total("grossMinor"), feeMinor: total("feeMinor"), netMinor: total("netMinor") }
      });
    }
    const [, route, encodedReference, trailing] = url.pathname.split("/");
    const reference = encodedReference ? decodeURIComponent(encodedReference) : null;
    if (!trailing && reference && syntheticRailReferenceSchema.safeParse(reference).success) {
      if (request.method === "GET" && route === "commands") return reply(response, 200, store.query(reference));
      if (request.method === "GET" && route === "evidence") return reply(response, 200, store.evidence(reference));
      if (request.method === "POST" && route === "controls") {
        const parsed = controlSchema.safeParse(await json(request));
        if (!parsed.success) return reply(response, 422, { code: "invalid_controls" });
        store.updateControl(reference, parsed.data);
        return reply(response, 200, store.getControl(reference));
      }
    }
    return reply(response, 404, { code: "endpoint_not_found" });
  };

  const server = createServer((request, response) => {
    void serve(request, response).catch((error: unknown) => {
      if (error instanceof SyntaxError || error instanceof URIError) {
        if (!response.destroyed) reply(response, 400, { code: "invalid_json" });
        return;
      }
      unhealthy = true;
      if (!response.destroyed) reply(response, 503, { code: "provider_unavailable" });
    });
  });
  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Synthetic rail has no TCP address.");
  return {
    origin: "http://127.0.0.1:" + address.port,
    close: () => new Promise<void>((resolveClose, reject) => {
      server.close((error) => error ? reject(error) : resolveClose());
      server.closeAllConnections();
    })
  };
}

if (require.main === module) {
  const { RAIL_SIMULATOR_PORT, RAIL_SIMULATOR_STORE, RAIL_SIMULATOR_TOKEN } = process.env;
  const port = z.coerce.number().int().min(1).max(65_535).parse(RAIL_SIMULATOR_PORT);
  if (!RAIL_SIMULATOR_STORE || !RAIL_SIMULATOR_TOKEN) {
    throw new Error("Set RAIL_SIMULATOR_STORE and RAIL_SIMULATOR_TOKEN before starting the synthetic rail.");
  }
  if (!isAbsolute(RAIL_SIMULATOR_STORE)) throw new Error("RAIL_SIMULATOR_STORE must be absolute.");
  const storePath = RAIL_SIMULATOR_STORE;
  void createRailSimulator({ port, storePath, token: RAIL_SIMULATOR_TOKEN })
    .then(({ origin }) => process.stdout.write("Synthetic rail ready at " + origin + "\n"))
    .catch((error: unknown) => {
      process.stderr.write(String(error) + "\n");
      process.exitCode = 1;
    });
}
