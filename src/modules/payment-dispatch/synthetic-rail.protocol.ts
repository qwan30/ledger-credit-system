import { z } from "zod";

export const syntheticRailReferenceSchema = z.string().min(1).max(128).regex(/^[a-zA-Z0-9][a-zA-Z0-9:_-]*$/);
export const syntheticRailAmountSchema = z.string().regex(/^[1-9][0-9]{0,17}$/);
export const syntheticRailFeeSchema = z.string().regex(/^(0|[1-9][0-9]{0,17})$/);
export const syntheticRailCurrencySchema = z.string().regex(/^[A-Z]{3}$/);
export const syntheticRailKindSchema = z.enum(["TRANSFER", "MERCHANT_CAPTURE", "MERCHANT_REFUND", "MERCHANT_PAYOUT"]);
export const syntheticRailStatusSchema = z.enum(["ACKNOWLEDGED", "SETTLED", "REJECTED"]);

export const syntheticRailCommandSchema = z.object({
  reference: syntheticRailReferenceSchema,
  kind: syntheticRailKindSchema,
  amountMinor: syntheticRailAmountSchema,
  currency: syntheticRailCurrencySchema,
  feeMinor: syntheticRailFeeSchema.optional(),
  parentReference: syntheticRailReferenceSchema.optional(),
  acceptUntil: z.string().datetime().optional()
}).strict().superRefine((command, context) => {
  if (!syntheticRailAmountSchema.safeParse(command.amountMinor).success ||
    !syntheticRailFeeSchema.safeParse(command.feeMinor ?? "0").success) return;
  if (BigInt(command.feeMinor ?? "0") >= BigInt(command.amountMinor)) {
    context.addIssue({ code: "custom", path: ["feeMinor"], message: "Fee must be less than the gross amount." });
  }
  const needsParent = command.kind === "MERCHANT_REFUND" || command.kind === "MERCHANT_PAYOUT";
  if (needsParent !== Boolean(command.parentReference) || (command.feeMinor !== undefined && command.kind !== "MERCHANT_CAPTURE")) {
    context.addIssue({ code: "custom", message: "Reference and fee fields must match the command kind." });
  }
});

export const syntheticRailResultSchema = z.object({
  status: syntheticRailStatusSchema,
  reference: syntheticRailReferenceSchema,
  eventId: syntheticRailReferenceSchema,
  amountMinor: syntheticRailAmountSchema,
  currency: syntheticRailCurrencySchema,
  feeMinor: syntheticRailFeeSchema,
  effectiveAt: z.string().datetime()
}).strict();

export const syntheticRailLookupSchema = z.union([
  z.object({ status: z.literal("NOT_FOUND") }).strict(),
  syntheticRailResultSchema
]);

export type SyntheticRailCommand = z.infer<typeof syntheticRailCommandSchema>;
export type SyntheticRailResult = z.infer<typeof syntheticRailResultSchema>;
export type SyntheticRailLookup = z.infer<typeof syntheticRailLookupSchema>;

export const SYNTHETIC_RAIL_PROVIDER = "synthetic";
export const SYNTHETIC_RAIL_DEDUP_MS = 86_400_000;

export function syntheticRetryWindowMs(contractVersion: string): number {
  return contractVersion === "synthetic-dedup-24h-v1" ? SYNTHETIC_RAIL_DEDUP_MS : 0;
}
