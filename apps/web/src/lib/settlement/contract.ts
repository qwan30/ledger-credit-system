import { z } from "zod";

const date = z.string().datetime({ offset: true });
const minor = z.string().regex(/^-?\d+$/);
const id = z.string();
const nullableText = z.string().nullable();

const dispatchSchema = z.object({
  status: z.string(),
  nextActionAt: date,
  leaseExpiresAt: date.nullable(),
  lastError: nullableText,
});

const postingSchema = z.object({
  id, direction: z.string(), amountMinor: minor, currency: z.string(), ledgerAccountId: id,
  ledgerAccount: z.object({ category: z.string() }),
});

const journalSchema = z.object({
  id, sourceOperationType: z.string(), effectiveAt: date, createdAt: date, effectKey: nullableText,
  postings: z.array(postingSchema),
});

const providerEventSchema = z.object({
  id, source: nullableText, effectiveAt: date.nullable(), amountMinor: minor.nullable(),
  currency: nullableText, processedAt: date.nullable(), providerEventId: nullableText.optional(),
  status: z.string().optional(), eventType: z.string().optional(), eventId: z.string().optional(),
  receivedAt: date.optional(), createdAt: date.optional(), disposition: nullableText.optional(),
});

export const timelineSchema = z.object({
  intents: z.array(z.object({
    id, kind: z.string(), reference: nullableText, provider: nullableText, status: z.string(),
    amountMinor: minor, currency: z.string(), createdAt: date, hasAcknowledgement: z.boolean(),
    nextAction: z.string(), dispatch: dispatchSchema.nullable(),
    journals: z.array(journalSchema), providerEvents: z.array(providerEventSchema),
  })),
  rows: z.array(z.object({
    id, externalRowId: id, reference: nullableText, batchKey: nullableText,
    currency: z.string(), grossMinor: minor, feeMinor: minor, netMinor: minor, effectiveAt: date,
    statement: z.object({ id, periodId: id, revision: z.number(), sourceFileId: z.string() }),
  })),
  decisions: z.array(z.object({
    id, code: z.string(), createdAt: date,
    currentHead: z.object({ periodId: id }).nullable(),
    run: z.object({ periodId: id, rulesVersion: z.string() }),
  })),
  timeline: z.array(z.object({ id, intentId: id.nullable(), at: date, event: z.string() })),
  evidenceLimit: z.number(),
});

const caseSchema = z.object({
  id, periodId: id, decisionId: id, code: z.string(), status: z.string(), currency: z.string(),
  exposureMinor: minor, assignedActorId: nullableText, createdAt: date, dueAt: date,
});
export const caseListSchema = z.object({
  cases: z.array(caseSchema.extend({ ageMs: z.number(), overdue: z.boolean() })),
  exposureByCurrency: z.array(z.object({ currency: z.string(), exposureMinor: minor })),
});

export const dispatchReviewSchema = z.array(z.object({
  intentId: id, kind: z.string(), provider: z.string(), reference: z.string(),
  amountMinor: minor, currency: z.string(), reason: nullableText, dueAt: date.nullable(),
}));

export const caseDetailSchema = caseSchema.extend({
  decision: z.object({
    createdAt: date, intentIds: z.array(id), statementRowIds: z.array(id),
    references: z.array(z.string()), batchKeys: z.array(z.string()),
  }),
  proposals: z.array(z.object({
    id, decisionId: id, action: z.string(), reason: z.string(), proposedBy: id,
    approvedBy: nullableText, approvedAt: date.nullable(), createdAt: date,
  })),
  history: z.array(z.object({
    id, actionType: z.string(), actorId: nullableText, occurredAt: date,
  })),
});

const closeSchema = z.object({
  id, status: z.string(), coverage: z.boolean(), createdAt: date, runId: id,
  totals: z.object({
    cutoffAt: date, currency: z.string(), statementRowCount: z.number(), matched: z.number(),
    unresolved: z.number(), exposureMinor: minor, heldExposureMinor: minor,
    approvedHolds: z.array(z.object({ caseId: id, proposalId: id })),
  }),
});

const statementSchema = z.object({
  id, revision: z.number(), sourceFileId: z.string(), sourceLabel: z.string(), checksum: z.string(),
  complete: z.boolean(), rowCount: z.number(), grossMinor: minor, feeMinor: minor, netMinor: minor,
  createdAt: date,
});

const periodSchema = z.object({
  id, provider: z.string(), kind: z.string(), currency: z.string(), startAt: date, cutoffAt: date,
  status: z.string(), statements: z.array(statementSchema), closes: z.array(closeSchema),
});
export const periodListSchema = z.array(periodSchema);
export const periodDetailSchema = periodSchema.extend({
  runs: z.array(z.object({
    id, mode: z.string(), rulesVersion: z.string(), keyCount: z.number(), changedCount: z.number(),
    sourceWatermark: minor, createdAt: date,
  })),
});

export type Timeline = z.infer<typeof timelineSchema>;
export type CaseDetail = z.infer<typeof caseDetailSchema>;
export type PeriodDetail = z.infer<typeof periodDetailSchema>;

export const lookupFields = ["intentId", "providerReference", "statementRowId", "batchKey"] as const;
export type LookupField = (typeof lookupFields)[number];
export const lookupLabels: Record<LookupField, string> = {
  intentId: "ID lệnh",
  providerReference: "Mã tham chiếu đối tác",
  statementRowId: "ID dòng sao kê",
  batchKey: "Mã lô",
};
export const uuidSchema = z.string().uuid();

export function readLookup(field: unknown, value: unknown) {
  const name = z.enum(lookupFields).safeParse(field);
  if (!name.success) return null;
  const schema = name.data === "intentId" || name.data === "statementRowId"
    ? uuidSchema : z.string().regex(/^[a-zA-Z0-9._:/-]{1,160}$/);
  const parsed = schema.safeParse(typeof value === "string" ? value.trim() : value);
  return parsed.success ? { field: name.data, value: parsed.data } : null;
}

export function canProposeRedrive(code: string, intents: string[]): boolean {
  return intents.length === 1 && ["AWAITING_FIRST_SEND", "SUBMISSION_UNCERTAIN", "AWAITING_FINAL"].includes(code);
}
