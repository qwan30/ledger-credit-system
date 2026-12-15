import "reflect-metadata";
import { AsyncLocalStorage } from "node:async_hooks";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Type } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { createApp } from "@/bootstrap";
import { PrismaService } from "@/common/prisma/prisma.service";
import type { NormalizedExternalRailEvent } from "@/modules/transfers/external-rail.adapter";
import { ExternalRailSimulatorService } from "@/modules/transfers/external-rail-simulator.service";
import { queryTransfer, submitTransfer, type RailStatus } from "./rail-evidence";

const mutation = z.object({ body: z.object({ data: z.object({
  transferRequestId: z.string().uuid(),
  status: z.literal("PENDING_EXTERNAL"),
}) }) });
type Boundary = "before-commit" | "after-commit";
type Transaction = (transaction: Prisma.TransactionClient) => Promise<unknown>;
type RequestSample = { key: string; startedAt: number };

function installTransactionBarrier(prisma: PrismaService, context: AsyncLocalStorage<RequestSample>): void {
  const matches = process.env.INTEGRITY_BARRIER_KEY;
  const boundary = process.env.INTEGRITY_BARRIER_BOUNDARY as Boundary | undefined;
  const commitLog = process.env.INTEGRITY_COMMIT_LOG;
  const original = prisma.$transaction.bind(prisma);
  const parkAtBoundary = async (result: unknown, phase: Boundary): Promise<void> => {
    const parsed = mutation.safeParse(result);
    if (!parsed.success) return;
    process.send?.({ signal: "barrier", boundary: phase, id: parsed.data.body.data.transferRequestId });
    await new Promise<never>(() => {});
  };
  prisma.$transaction = ((query: Transaction | Promise<unknown>[], options: unknown) => {
    const request = context.getStore();
    if (!request || (request.key !== matches && !commitLog) || typeof query !== "function") {
      return Reflect.apply(original, undefined, [query, options]) as Promise<unknown>;
    }
    const result = Reflect.apply(original, undefined, [async (transaction: Prisma.TransactionClient) => {
      const value = await query(transaction);
      if (request.key === matches && boundary === "before-commit") await parkAtBoundary(value, boundary);
      return value;
    }, options]) as Promise<unknown>;
    return result.then(async (value) => {
      const elapsedMs = performance.now() - request.startedAt;
      const parsed = commitLog ? mutation.safeParse(value) : null;
      if (commitLog && parsed?.success) {
        appendFileSync(commitLog, JSON.stringify({ key: request.key, id: parsed.data.body.data.transferRequestId, elapsedMs }) + "\n");
      }
      if (request.key === matches && boundary === "after-commit") await parkAtBoundary(value, boundary);
      return value;
    });
  }) as typeof prisma.$transaction;
}

function baselineEvents(status: RailStatus, transferRequestId: string, externalReference: string): NormalizedExternalRailEvent[] {
  if (status === "NOT_FOUND") return [];
  const acknowledged = {
    provider: "simulator", transferRequestId, externalReference,
    providerEventId: `${externalReference}:ack`, eventType: "ACKNOWLEDGED" as const, payload: { status }
  };
  if (status === "ACKNOWLEDGED") return [acknowledged];
  return [acknowledged, {
    ...acknowledged, providerEventId: `${externalReference}:${status}`,
    eventType: status === "REJECTED" ? "FAILED" : "SETTLED",
    ...(status === "REJECTED" ? { failureReason: "Synthetic rail rejected the command." } : {})
  }];
}

function installBaselineAdapter(simulator: ExternalRailSimulatorService, prisma: PrismaService): void {
  const origin = z.string().url().parse(process.env.PAYMENT_RAIL_SIMULATOR_URL);
  const token = z.string().min(16).parse(process.env.PAYMENT_RAIL_SIMULATOR_TOKEN);
  simulator.submitTransfer = async ({ transferRequestId, externalReference }) => {
    const { currency, amountMinor } = await prisma.transferRequest.findUniqueOrThrow({
      where: { id: transferRequestId }, select: { amountMinor: true, currency: true }
    });
    const status = await submitTransfer(origin, token, {
      kind: "TRANSFER", reference: externalReference, amountMinor: amountMinor.toString(), currency
    });
    return baselineEvents(status, transferRequestId, externalReference);
  };
  simulator.reconcileTransfer = async ({ transferRequestId, externalReference }) => {
    const status = await queryTransfer(origin, token, externalReference);
    return baselineEvents(status, transferRequestId, externalReference).at(-1) ?? null;
  };
}

async function main(): Promise<void> {
  if (!process.send) throw new Error("Start app-child.ts via the payment integrity runner.");
  const context = new AsyncLocalStorage<RequestSample>();
  const app = await createApp();
  const prisma = app.get(PrismaService);
  app.getHttpAdapter().getInstance().addHook("onRequest", (request, _reply, done) => {
    const value = request.headers["idempotency-key"];
    if (typeof value === "string") context.run({ key: value, startedAt: performance.now() }, done);
    else done();
  });
  installTransactionBarrier(prisma, context);
  if (process.env.INTEGRITY_VARIANT === "A") {
    installBaselineAdapter(app.get(ExternalRailSimulatorService), prisma);
  }
  if (process.env.INTEGRITY_PAUSE_DISPATCH === "1") {
    const path = resolve("src/modules/payment-dispatch/payment-dispatch.service.ts");
    const module = await import(pathToFileURL(path).href) as { PaymentDispatchService: Type<{ drain: () => Promise<void> }> };
    app.get(module.PaymentDispatchService).drain = () => Promise.resolve();
  }
  if (process.env.INTEGRITY_PAUSE_INBOX === "1") {
    const path = resolve("src/modules/transfers/external-rail.service.ts");
    const module = await import(pathToFileURL(path).href) as {
      ExternalRailService: Type<{ applyObservation: (id: string) => Promise<unknown> }>;
    };
    app.get(module.ExternalRailService).applyObservation = (observationId) => {
      process.send?.({ signal: "inbox", observationId });
      return new Promise<never>(() => {});
    };
  }
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address() as AddressInfo;
  process.send({ signal: "ready", origin: `http://127.0.0.1:${address.port}` });
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
