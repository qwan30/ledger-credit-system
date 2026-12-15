"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";

import { uuidSchema } from "@/lib/settlement/contract";
import { SettlementApiError, settlementRequest } from "@/lib/settlement/server";

const mutationResult = z.object({ id: z.string() }).passthrough().or(z.object({ run: z.unknown() }).passthrough());
const reason = z.string().trim().min(5).max(500);
const root = "/ops/settlement";

function extract(form: FormData, fields: string[]) {
  return Object.fromEntries(fields.map((field) => [field, form.get(field)]));
}

export async function updateCase(form: FormData) {
  const id = uuidSchema.parse(form.get("caseId"));
  const action = z.enum(["assign", "propose", "approve"]).parse(form.get("action"));
  const key = uuidSchema.parse(form.get("idempotencyKey"));
  const returnPath = `${root}?caseId=${id}` as const;
  let endpoint = `/cases/${id}`;
  let body: unknown;

  try {
    if (action === "assign") {
      const parsed = z.object({ assignedActorId: uuidSchema.or(z.literal("")), reason })
        .parse(extract(form, ["assignedActorId", "reason"]));
      endpoint += "/assign";
      body = { assignedActorId: parsed.assignedActorId || null, reason: parsed.reason };
    } else if (action === "propose") {
      endpoint += "/proposals";
      const decision = z.enum(["APPROVE_HOLD", "REDRIVE"]).parse(form.get("decision"));
      body = { action: decision, reason: reason.parse(form.get("reason")) };
    } else {
      endpoint += `/proposals/${uuidSchema.parse(form.get("proposalId"))}/approve`;
    }
    await settlementRequest(endpoint, mutationResult, { write: true, idempotencyKey: key, ...(body ? { body } : {}) });
  } catch (error) {
    redirect(`${returnPath}&error=${encodeURIComponent(error instanceof SettlementApiError ? error.code : "validation_error")}`);
  }
  redirect(returnPath);
}

export async function updatePeriod(form: FormData) {
  const period = uuidSchema.parse(form.get("periodId"));
  const action = z.enum(["reconcile", "close", "import"]).parse(form.get("action"));
  const returnPath = `${root}?periodId=${period}` as const;
  try {
    let body: unknown;
    let endpoint = `/periods/${period}/${action}`;
    if (action === "reconcile") {
      body = { mode: z.enum(["FULL", "INCREMENTAL"]).parse(form.get("mode")) };
    } else if (action === "import") {
      const file = form.get("statement");
      if (!(file instanceof File) || file.size < 1 || file.size > 900_000) {
        throw new SettlementApiError(422, "invalid_statement_file");
      }
      endpoint = "/statements";
      const data = z.record(z.unknown()).parse(JSON.parse(await file.text()));
      body = { ...data, periodId: period };
    }
    const key = uuidSchema.parse(form.get("idempotencyKey"));
    await settlementRequest(endpoint, mutationResult, { write: true, idempotencyKey: key, ...(body ? { body } : {}) });
  } catch (error) {
    redirect(`${returnPath}&error=${encodeURIComponent(error instanceof SettlementApiError ? error.code : "validation_error")}`);
  }
  redirect(returnPath);
}

export async function registerPeriod(form: FormData) {
  let id: string;
  try {
    const data = z.object({
      provider: z.string().min(1).max(64), kind: z.enum(["TRANSFER", "MERCHANT_CAPTURE", "MERCHANT_REFUND", "MERCHANT_PAYOUT"]),
      currency: z.string().regex(/^[A-Z]{3}$/), startAt: z.string().datetime({ offset: true }),
      cutoffAt: z.string().datetime({ offset: true }),
    }).parse(extract(form, ["provider", "kind", "currency", "startAt", "cutoffAt"]));
    const response = await settlementRequest("/periods", z.object({ id: uuidSchema }), {
      write: true, idempotencyKey: randomUUID(), body: data,
    });
    id = response.id;
  } catch (error) {
    redirect(`${root}?error=${encodeURIComponent(error instanceof SettlementApiError ? error.code : "validation_error")}`);
  }
  redirect(`${root}?periodId=${id}`);
}
