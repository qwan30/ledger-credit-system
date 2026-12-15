import { createHash } from "node:crypto";
import type { LedgerAccountCategory, MerchantPaymentCommand, Prisma } from "@prisma/client";

import { AppException } from "@/common/errors/app-exception";
import { Money } from "@/common/money/money";
import type { LedgerService } from "@/modules/ledger/ledger.service";

type Category = Extract<LedgerAccountCategory,
  | "MERCHANT_RECEIVABLE"
  | "MERCHANT_PAYABLE"
  | "MERCHANT_BANK_CASH"
  | "MERCHANT_PROCESSING_EXPENSE"
  | "MERCHANT_REFUND_RECEIVABLE">;

interface PostingRule {
  category: Category;
  direction: "DEBIT" | "CREDIT";
  amountMinor: bigint;
}

export function calculateSyntheticCaptureFee(amountMinor: bigint): bigint {
  return amountMinor * 2n / 100n;
}

export function merchantLedgerAccountId(category: Category, currency: string, merchantActorId: string): string {
  const owner = category === "MERCHANT_PAYABLE" || category === "MERCHANT_REFUND_RECEIVABLE"
    ? merchantActorId
    : "platform";
  const hash = createHash("sha256").update(JSON.stringify(["merchant-ledger-v1", category, currency, owner])).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), "8" + hash.slice(13, 16),
    "8" + hash.slice(17, 20), hash.slice(20, 32)].join("-");
}

export function expectedCommandPostings(command: Pick<MerchantPaymentCommand, "kind" | "amountMinor" | "refundAfterPayout">): PostingRule[] {
  const amountMinor = command.amountMinor;
  switch (command.kind) {
    case "MERCHANT_CAPTURE":
      return [
        { category: "MERCHANT_RECEIVABLE", direction: "DEBIT", amountMinor },
        { category: "MERCHANT_PAYABLE", direction: "CREDIT", amountMinor }
      ];
    case "MERCHANT_REFUND":
      return [
        { category: command.refundAfterPayout ? "MERCHANT_REFUND_RECEIVABLE" : "MERCHANT_PAYABLE",
          direction: "DEBIT", amountMinor },
        { category: "MERCHANT_BANK_CASH", direction: "CREDIT", amountMinor }
      ];
    case "MERCHANT_PAYOUT":
      return [
        { category: "MERCHANT_PAYABLE", direction: "DEBIT", amountMinor },
        { category: "MERCHANT_BANK_CASH", direction: "CREDIT", amountMinor }
      ];
  }
}

export function expectedReceiptPostings(grossMinor: bigint, feeMinor: bigint, netMinor: bigint): PostingRule[] {
  return [
    { category: "MERCHANT_BANK_CASH", direction: "DEBIT", amountMinor: netMinor },
    ...(feeMinor > 0n ? [{ category: "MERCHANT_PROCESSING_EXPENSE", direction: "DEBIT", amountMinor: feeMinor }] as const : []),
    { category: "MERCHANT_RECEIVABLE", direction: "CREDIT", amountMinor: grossMinor }
  ];
}

export async function postMerchantJournal(
  tx: Prisma.TransactionClient,
  ledger: LedgerService,
  input: {
    merchantActorId: string;
    currency: string;
    effectiveAt: Date;
    sourceOperationType: string;
    correlationId: string;
    effectKey: string;
    rules: PostingRule[];
  }
): Promise<string> {
  const postings = input.rules.map((rule) => ({
    ...rule,
    ledgerAccountId: merchantLedgerAccountId(rule.category, input.currency, input.merchantActorId)
  })).sort((left, right) => left.ledgerAccountId.localeCompare(right.ledgerAccountId));
  const accounts = postings.map((posting) => ({
    id: posting.ledgerAccountId,
    category: posting.category,
    currency: input.currency,
    normalBalanceDirection: posting.category === "MERCHANT_PAYABLE" ? "CREDIT" as const : "DEBIT" as const
  }));
  await tx.ledgerAccount.createMany({ data: accounts, skipDuplicates: true });
  const actual = await tx.ledgerAccount.findMany({
    where: { id: { in: accounts.map(({ id }) => id) } }
  });
  if (actual.length !== accounts.length || !accounts.every((account) => actual.some((row) =>
    account.id === row.id && account.category === row.category && account.currency === row.currency &&
    account.normalBalanceDirection === row.normalBalanceDirection && !row.accountId
  ))) {
    throw new AppException(500, "merchant_chart_mismatch", "Merchant ledger accounts do not match their configured roles.");
  }
  const entry = await ledger.postJournalEntry(tx, {
    effectiveAt: input.effectiveAt,
    sourceOperationType: input.sourceOperationType,
    correlationId: input.correlationId,
    idempotencyKey: input.effectKey,
    effectKey: input.effectKey,
    postings: postings.map(({ ledgerAccountId, direction, amountMinor }) => ({
      ledgerAccountId, direction, amount: Money.fromMinorUnits(input.currency, amountMinor)
    }))
  });
  return entry.journalEntry.id;
}
