import { z } from "zod";

import {
  BANK_TX_DIRECTIONS,
  MERCHANT_SECTORS,
  SWIPE_TRIAGE_CLASSIFICATIONS
} from "@/modules/merchants/merchants.types";

export const positiveVndMinorSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, "VND minor units must be a base-10 integer string.")
  .refine((value) => /^\d+$/.test(value) && BigInt(value) > 0n, "VND amount must be strictly positive.");

export const simulateVietQrSchema = z.object({
  amountMinor: positiveVndMinorSchema,
  itemLabel: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().min(1).max(240).optional()
});

export type SimulateVietQrInput = z.infer<typeof simulateVietQrSchema>;

export const simulateBankTxSchema = z.object({
  direction: z.enum(BANK_TX_DIRECTIONS),
  amountMinor: positiveVndMinorSchema,
  counterpartyName: z.string().trim().min(1).max(120),
  bankNarrative: z.string().trim().min(1).max(240),
  aiSuggestedCategory: z.enum(SWIPE_TRIAGE_CLASSIFICATIONS).optional()
});

export type SimulateBankTxInput = z.infer<typeof simulateBankTxSchema>;

export const swipeTriageParamsSchema = z.object({
  itemId: z.string().trim().min(1).max(100)
});

export const swipeTriageBodySchema = z.object({
  classification: z.enum(SWIPE_TRIAGE_CLASSIFICATIONS)
});

export type SwipeTriageInput = z.infer<typeof swipeTriageBodySchema>;

export const updateMerchantSectorSchema = z.object({
  sector: z.enum(MERCHANT_SECTORS)
});

export type UpdateMerchantSectorInput = z.infer<typeof updateMerchantSectorSchema>;

export const createLoanOfferSchema = z.object({
  lenderName: z.string().trim().min(1).max(100),
  productName: z.string().trim().min(1).max(120),
  maxAmountMinor: positiveVndMinorSchema,
  annualInterestRatePercent: z.number().positive().max(100),
  tenorMonths: z.number().int().min(1).max(120),
  reviewerNote: z.string().trim().min(1).max(240).optional()
});

export type CreateLoanOfferInput = z.infer<typeof createLoanOfferSchema>;

export const loanOfferParamsSchema = z.object({
  offerId: z.string().trim().min(1).max(100)
});
