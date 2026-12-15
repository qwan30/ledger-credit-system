import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { createRailSimulator } from "../../scripts/payment-rail-simulator/server";

const token = "test-simulator-token";
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
const capture = {
  reference: "capture-test",
  kind: "MERCHANT_CAPTURE",
  currency: "VND",
  amountMinor: "100000",
  feeMinor: "2000"
};
const transfer = { reference: "transfer-test", kind: "TRANSFER", currency: "VND", amountMinor: "10000" };
const evidenceSchema = z.object({ attemptCount: z.number(), acceptanceCount: z.number() }).passthrough();
const statementSchema = z.object({ rows: z.array(z.record(z.unknown())) });

describe("durable synthetic provider", () => {
  let directory: string;
  let simulator: Awaited<ReturnType<typeof createRailSimulator>>;
  const start = () => createRailSimulator({ port: 0, storePath: join(directory, "provider.jsonl"), token });
  const get = (path: string) => fetch(simulator.origin + path, { headers });
  const post = (path: string, body: object) => fetch(simulator.origin + path, {
    method: "POST", headers, body: JSON.stringify(body)
  });
  const readEvidence = async (reference: string) => evidenceSchema.parse(await (await get("/evidence/" + reference)).json());

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), "payment-rail-test-"));
    simulator = await start();
  });

  afterEach(async () => {
    await simulator.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it("counts rate-limited requests separately from accepted effects", async () => {
    expect((await post("/admission-window", { blockedMs: 10_000 })).status).toBe(200);
    expect((await post("/commands", transfer)).status).toBe(429);
    expect(await readEvidence(transfer.reference)).toMatchObject({ attemptCount: 1, acceptanceCount: 0 });
    expect((await post("/admission-window", { blockedMs: 0 })).status).toBe(200);
    expect((await post("/commands", transfer)).status).toBe(200);
    expect(await readEvidence(transfer.reference)).toMatchObject({ attemptCount: 2, acceptanceCount: 1 });
  });

  it("persists an acceptance before losing the response and deduplicates the same command across restart", async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    await post("/controls/capture-test", { dropResponseOnce: true, queryHiddenUntil: future });
    await expect(post("/commands", capture)).rejects.toThrow();
    await expect((await get("/commands/capture-test")).json()).resolves.toEqual({ status: "NOT_FOUND" });
    const evidence = await readEvidence("capture-test");
    expect(evidence).toMatchObject({ attemptCount: 1, acceptanceCount: 1 });
    await simulator.close();
    simulator = await start();
    await post("/controls/capture-test", { queryHiddenUntil: null });
    const accepted: unknown = await (await get("/commands/capture-test")).json();
    expect(accepted).toMatchObject({ status: "SETTLED", amountMinor: "100000", feeMinor: "2000" });
    await expect((await post("/commands", capture)).json()).resolves.toEqual(accepted);
    expect((await post("/commands", { ...capture, amountMinor: "100001" })).status).toBe(409);
    await expect((await get("/evidence/capture-test")).json()).resolves.toMatchObject({
      attemptCount: 3, acceptanceCount: 1
    });
    const statement = statementSchema.parse(
      await (await get("/statement?currency=VND&startAt=2020-01-01T00:00:00.000Z&cutoffAt=2099-01-01T00:00:00.000Z")).json()
    );
    expect(statement.rows).toEqual([expect.objectContaining({
      reference: "capture-test", kind: "MERCHANT_CAPTURE", grossMinor: "100000",
      feeMinor: "2000", netMinor: "98000"
    })]);
  });

  it("records an attempt without an acceptance while admission is paused", async () => {
    await post("/controls/transfer-test", { pauseBeforeAccept: true });
    const submission = post("/commands", transfer);
    await expect.poll(async () => (await readEvidence("transfer-test")).attemptCount).toBe(1);
    await expect((await get("/evidence/transfer-test")).json()).resolves.toMatchObject({ acceptanceCount: 0 });
    await post("/controls/transfer-test", { pauseBeforeAccept: false });
    expect((await submission).status).toBe(200);
    await expect((await get("/evidence/transfer-test")).json()).resolves.toMatchObject({ acceptanceCount: 1 });
  });

  it("checks the admission deadline after releasing a stalled attempt", async () => {
    const acceptUntil = new Date(Date.now() + 300).toISOString();
    await post("/controls/transfer-test", { pauseBeforeAccept: true });
    const submission = post("/commands", { ...transfer, acceptUntil });
    await expect.poll(async () => (await readEvidence("transfer-test")).attemptCount).toBe(1);
    await expect.poll(() => Date.now() > Date.parse(acceptUntil)).toBe(true);
    await post("/controls/transfer-test", { pauseBeforeAccept: false });
    expect((await submission).status).toBe(409);
    await expect((await get("/evidence/transfer-test")).json()).resolves.toMatchObject({
      attemptCount: 1, acceptanceCount: 0, financialEffectCount: 0
    });
  });

  it("observes two effects on an explicitly non-deduplicating rail and rejects unsigned controls", async () => {
    const unsigned = await fetch(simulator.origin + "/controls/transfer-test", { method: "POST" });
    expect(unsigned.status).toBe(401);
    await post("/controls/transfer-test", { deduplicate: false });
    expect((await post("/commands", transfer)).status).toBe(200);
    expect((await post("/commands", transfer)).status).toBe(200);
    await expect((await get("/evidence/transfer-test")).json()).resolves.toMatchObject({
      attemptCount: 2, acceptanceCount: 2
    });
  });
});
