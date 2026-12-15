import { z } from "zod";

export const minorUnitsInputSchema = z.union([
  z.number().int().safe(),
  z
    .string()
    .trim()
    .max(20)
    .regex(/^-?\d+$/, "Minor units string must contain only integer digits.")
]);

export const moneySchema = z.object({
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
  minorUnits: minorUnitsInputSchema
});

export const internalDestinationSchema = z.object({
  type: z.literal("INTERNAL_ACCOUNT"),
  accountId: z.string().uuid()
});

export const externalDestinationSchema = z.object({
  type: z.literal("EXTERNAL_BANK"),
  provider: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .transform((value) => value.toLowerCase())
    .refine((value) => /^[a-z0-9-]+$/.test(value), {
      message: "Provider must use lowercase letters, numbers, or hyphens."
    })
    .optional(),
  bankCode: z.string().trim().min(2).max(32),
  accountNumber: z.string().trim().min(4).max(64),
  accountName: z.string().trim().min(1).max(200)
});

export const createTransferSchema = z
  .object({
    sourceAccountId: z.string().uuid(),
    destination: z.union([internalDestinationSchema, externalDestinationSchema]),
    amount: moneySchema,
    purpose: z.string().trim().max(200).optional()
  })
  .refine(
    (value) =>
      value.destination.type !== "INTERNAL_ACCOUNT" || value.sourceAccountId !== value.destination.accountId,
    {
      message: "Source and destination accounts must be different.",
      path: ["destination", "accountId"]
    }
  );

export type CreateTransferRequest = z.infer<typeof createTransferSchema>;
