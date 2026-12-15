import { z } from "zod";

const postgresBigIntMax = 9223372036854775807n;
const amount = z.string().regex(/^(0|[1-9][0-9]{0,18})$/)
  .pipe(z.string().refine((value) => BigInt(value) <= postgresBigIntMax));
const positiveAmount = amount.refine((value) => value !== "0");
const isoDate = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const currency = z.string().regex(/^[A-Z]{3}$/);
const identifier = z.string().trim().min(1).max(160).regex(/^[a-zA-Z0-9._:/-]+$/);
const provider = z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/);
const kinds = z.enum(["TRANSFER", "MERCHANT_CAPTURE", "MERCHANT_REFUND", "MERCHANT_PAYOUT"]);
const uuid = z.string().uuid();

export const periodSchema = z.object({
  provider, kind: kinds, currency, startAt: isoDate, cutoffAt: isoDate
}).strict().refine(({ startAt, cutoffAt }) => {
  const width = cutoffAt.getTime() - startAt.getTime();
  return width > 0 && width <= 92 * 86400000;
}, { path: ["cutoffAt"], message: "Cutoff must follow the period start by at most 92 days." });

const rowSchema = z.object({
  externalRowId: identifier,
  reference: identifier.optional(),
  batchKey: identifier.optional(),
  currency,
  grossMinor: positiveAmount,
  feeMinor: amount,
  netMinor: amount,
  effectiveAt: isoDate
}).strict();

export const statementSchema = z.object({
  periodId: uuid,
  sourceFileId: identifier,
  sourceChecksum: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  sourceLabel: z.enum(["synthetic", "authorized-sandbox"]),
  schemaVersion: z.literal(1),
  replacesStatementId: uuid.optional(),
  complete: z.boolean(),
  control: z.object({
    rowCount: z.number().int().min(0).max(2000),
    grossMinor: amount,
    feeMinor: amount,
    netMinor: amount
  }).strict(),
  rows: z.array(rowSchema).max(2000)
}).strict();

export const periodParams = z.object({ periodId: uuid });
export const caseParams = z.object({ caseId: uuid });
export const approvalParams = z.object({ caseId: uuid, proposalId: uuid });
export const idempotencyKeySchema = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9._:/-]+$/);
export const reconcileSchema = z.object({ mode: z.enum(["INCREMENTAL", "FULL"]).default("INCREMENTAL") }).strict();
export const caseQuerySchema = z.object({
  periodId: uuid.optional(),
  status: z.enum(["OPEN", "HELD", "CLOSED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
}).strict();
export const assignSchema = z.object({ assignedActorId: uuid.nullable(), reason: z.string().trim().min(5).max(500) }).strict();
export const proposalSchema = z.object({
  action: z.enum(["APPROVE_HOLD", "REDRIVE"]),
  reason: z.string().trim().min(5).max(500)
}).strict();
export const timelineQuerySchema = z.object({
  intentId: uuid.optional(), providerReference: identifier.optional(), statementRowId: uuid.optional(), batchKey: identifier.optional()
}).strict().refine((value) => Object.values(value).filter(Boolean).length === 1, {
  message: "Provide exactly one timeline identifier."
});

export type StatementInput = z.infer<typeof statementSchema>;
export type CaseFilters = z.infer<typeof caseQuerySchema>;
export type AssignmentInput = z.infer<typeof assignSchema>;
export type ProposalInput = z.infer<typeof proposalSchema>;
export type TimelineQuery = z.infer<typeof timelineQuerySchema>;
