import { z } from "zod";

import { syntheticRailAmountSchema } from "@/modules/payment-dispatch/synthetic-rail.protocol";

export const merchantOrderSchema = z.object({
  amountMinor: syntheticRailAmountSchema,
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/)
}).strict();

export const merchantRefundSchema = z.object({ amountMinor: syntheticRailAmountSchema }).strict();
export const merchantPayoutSchema = z.object({}).strict();
export const merchantOrderIdSchema = z.string().uuid();
export const merchantIdempotencyKeySchema = z.string().min(1).max(128).regex(/^[!-~]+$/);

export type MerchantOrderInput = z.infer<typeof merchantOrderSchema>;
export type MerchantRefundInput = z.infer<typeof merchantRefundSchema>;
