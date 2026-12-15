import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { railRequest } from "./rail-evidence";

export const reconQueue = "external-transfer.reconcile-pending";
export const transferAmount = 4_000n;

const providerEvidence = z.object({
  attemptCount: z.number().int().nonnegative(),
  acceptanceCount: z.number().int().nonnegative(),
  acceptances: z.array(z.object({
    command: z.object({ amountMinor: z.string(), currency: z.string(), reference: z.string(), kind: z.literal("TRANSFER") }),
    acceptedAt: z.string().datetime()
  }))
});

export async function readEvidence(
  prisma: PrismaClient, id: string, accountId: string, origin: string, token: string, reference: string
) {
  const [transfer, journals, balance, events, jobs, queueScans, provider, tables] = await Promise.all([
    prisma.transferRequest.findUnique({ where: { id }, select: {
      id: true, status: true, externalReference: true, lastExternalReconciliationAttemptAt: true
    } }),
    prisma.journalEntry.findMany({ where: { transferRequestId: id }, select: {
      id: true, sourceOperationType: true, postings: { select: {
        direction: true, amountMinor: true, currency: true,
        ledgerAccount: { select: { accountId: true, category: true } }
      } }
    } }),
    prisma.balanceProjection.findUniqueOrThrow({ where: { accountId } }),
    prisma.externalTransferEvent.findMany({ where: { transferRequestId: id }, select: {
      eventType: true, providerEventId: true, processedAt: true
    } }),
    prisma.$queryRaw<Array<{ name: string; state: string; id: string }>>`
      SELECT name, state::text, id FROM pgboss.job
      WHERE data->>'transferRequestId' = ${id}
      UNION ALL
      SELECT name, state::text, id FROM pgboss.archive
      WHERE data->>'transferRequestId' = ${id}
    `,
    prisma.$queryRaw<Array<{ id: string; completedOn: Date }>>`
      SELECT id, completed_on AS "completedOn" FROM pgboss.job
      WHERE name = ${reconQueue} AND state = 'completed'
    `,
    railRequest(origin, token, `/evidence/${encodeURIComponent(reference)}`),
    prisma.$queryRaw<Array<{ name: string | null }>>`SELECT to_regclass('public.payment_dispatch')::text AS name`
  ]);
  const dispatch = tables[0]?.name ? await prisma.$queryRaw<Array<{ status: string; reference: string; firstSendAt: Date | null }>>`
    SELECT status::text, reference, "firstSendAt" FROM payment_dispatch WHERE "intentId"::text = ${id}
  ` : [];
  return { transfer, journals, balance: balance.currentMinor, events, jobs, queueScans,
    provider: providerEvidence.parse(provider), dispatch };
}

export type Evidence = Awaited<ReturnType<typeof readEvidence>>;

export function assertLedger(
  evidence: Evidence, accountId: string, balanceBefore: bigint, expected: "uncommitted" | "initiated" | "settled"
): void {
  if (expected === "uncommitted") {
    assert.equal(evidence.transfer, null);
    assert.equal(evidence.journals.length, 0);
    assert.equal(evidence.balance, balanceBefore);
    assert.equal(evidence.dispatch.length, 0);
    return;
  }

  assertTransferJournals(evidence.journals, accountId, expected);
  assert.equal(evidence.balance, balanceBefore - transferAmount);
}

export function assertTransferJournals(
  journals: Evidence["journals"], accountId: string, expected: "initiated" | "settled"
): void {
  const expectedOperations = expected === "settled"
    ? ["INTERBANK_TRANSFER_INITIATED", "INTERBANK_TRANSFER_SETTLED"] : ["INTERBANK_TRANSFER_INITIATED"];
  assert.deepEqual(journals.map(({ sourceOperationType }) => sourceOperationType).sort(), expectedOperations);
  const postings = (operation: string) => {
    const journal = journals.find(({ sourceOperationType }) => sourceOperationType === operation);
    assert.ok(journal);
    return journal.postings.map((posting) => ({
      direction: posting.direction,
      amountMinor: posting.amountMinor,
      currency: posting.currency,
      category: posting.ledgerAccount.category,
      accountId: posting.ledgerAccount.accountId
    })).sort((a, b) => a.direction.localeCompare(b.direction));
  };
  assert.deepEqual(postings("INTERBANK_TRANSFER_INITIATED"), [
    { direction: "CREDIT", amountMinor: transferAmount, currency: "USD", category: "CLEARING", accountId: null },
    { direction: "DEBIT", amountMinor: transferAmount, currency: "USD", category: "CUSTOMER", accountId }
  ]);
  if (expected === "settled") {
    assert.deepEqual(postings("INTERBANK_TRANSFER_SETTLED"), [
      { direction: "CREDIT", amountMinor: transferAmount, currency: "USD", category: "EXTERNAL_SETTLEMENT", accountId: null },
      { direction: "DEBIT", amountMinor: transferAmount, currency: "USD", category: "CLEARING", accountId: null }
    ]);
  }
}

export function assertProvider(evidence: Evidence, reference: string, expectedAcceptanceCount: number): void {
  assert.equal(evidence.provider.acceptanceCount, expectedAcceptanceCount);
  assert.equal(evidence.provider.acceptances.length, expectedAcceptanceCount);
  for (const acceptance of evidence.provider.acceptances) {
    assert.deepEqual(acceptance.command, {
      amountMinor: transferAmount.toString(), currency: "USD", reference, kind: "TRANSFER"
    });
  }
}
