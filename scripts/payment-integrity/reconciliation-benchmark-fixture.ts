import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { seedDemoData } from "../../tests/support/fixtures";

export const scope = { provider: "synthetic", kind: "TRANSFER", currency: "USD" } as const;
export const differenceMinor = 7n;

export function fixtureRows(total: number, pairs: number, effectiveAt: Date) {
  const clean = total - pairs * 2;
  return Array.from({ length: total }, (_, index) => ({
    index,
    id: randomUUID(),
    reference: `recon-fixture-${index}`,
    eventId: randomUUID(),
    initiatedId: randomUUID(),
    settledId: randomUUID(),
    amount: 500n + BigInt(index % 149),
    statementDelta: index < clean ? 0n : (index - clean) % 2 === 0 ? differenceMinor : -differenceMinor,
    availableInPair: index < clean ? 0 : Math.floor((index - clean) / 2) + 1,
    effectiveAt
  }));
}

type FixtureRow = ReturnType<typeof fixtureRows>[number];

export function statementRows(rows: FixtureRow[]) {
  const statements = rows.map((row) => ({
    externalRowId: `independent-statement-${row.index}`,
    reference: row.reference,
    currency: scope.currency,
    grossMinor: (row.amount + row.statementDelta).toString(),
    feeMinor: "0",
    netMinor: (row.amount + row.statementDelta).toString(),
    effectiveAt: row.effectiveAt.toISOString()
  }));
  const total = statements.reduce((sum, row) => sum + BigInt(row.grossMinor), 0n);
  assert.equal(total, rows.reduce((sum, row) => sum + row.amount, 0n));
  return { rows: statements, control: { rowCount: statements.length, grossMinor: total.toString(), feeMinor: "0", netMinor: total.toString() } };
}

async function journal(
  tx: Prisma.TransactionClient, rows: FixtureRow[], effect: "initiated" | "settled", debit: string, credit: string
) {
  const id = (row: FixtureRow) => effect === "initiated" ? row.initiatedId : row.settledId;
  await tx.journalEntry.createMany({ data: rows.map((row) => ({
    id: id(row), effectiveAt: row.effectiveAt, transferRequestId: row.id, effectKey: `transfer:${row.id}:${effect}`,
    sourceOperationType: effect === "initiated" ? "INTERBANK_TRANSFER_INITIATED" : "INTERBANK_TRANSFER_SETTLED"
  })) });
  await tx.posting.createMany({ data: rows.flatMap((row) => [
    { journalEntryId: id(row), ledgerAccountId: debit, direction: "DEBIT", amountMinor: row.amount, currency: scope.currency },
    { journalEntryId: id(row), ledgerAccountId: credit, direction: "CREDIT", amountMinor: row.amount, currency: scope.currency }
  ]) });
}

export async function seedFixture(prisma: PrismaClient, rows: FixtureRow[]) {
  const demo = await seedDemoData(prisma);
  const accountIds = await Promise.all([
    prisma.ledgerAccount.findUniqueOrThrow({ where: { accountId: demo.savingsAccountId } }),
    prisma.ledgerAccount.findFirstOrThrow({ where: { category: "CLEARING", currency: scope.currency, accountId: null } }),
    prisma.ledgerAccount.findFirstOrThrow({ where: { category: "EXTERNAL_SETTLEMENT", currency: scope.currency, accountId: null } })
  ]);
  const [customer, clearing, external] = accountIds;
  await prisma.$transaction(async (tx) => {
    await tx.transferRequest.createMany({ data: rows.map((row) => ({
      id: row.id, transferType: "INTERBANK", status: "PENDING_EXTERNAL", sourceAccountId: demo.savingsAccountId,
      amountMinor: row.amount, currency: scope.currency, idempotencyKey: row.reference, requestHash: row.reference,
      externalRailProvider: scope.provider, externalReference: row.reference, createdAt: row.effectiveAt
    })) });
    await journal(tx, rows, "initiated", customer.id, clearing.id);
    const posted = rows.reduce((sum, row) => sum + row.amount, 0n);
    const balance = await tx.balanceProjection.update({ where: { accountId: demo.savingsAccountId },
      data: { currentMinor: { decrement: posted } }
    });
    assert.ok(balance.currentMinor >= 0n);
  }, { timeout: 30_000 });
  const settlementAccounts = { clearing: clearing.id, external: external.id };
  await settleRows(prisma, rows.filter(({ availableInPair }) => availableInPair === 0), settlementAccounts);
  return settlementAccounts;
}

export async function settleRows(prisma: PrismaClient, rows: FixtureRow[], accounts: { clearing: string; external: string }) {
  await prisma.$transaction(async (tx) => {
    const update = await tx.transferRequest.updateMany({ where: { id: { in: rows.map(({ id }) => id) }, status: "PENDING_EXTERNAL" },
      data: { status: "SETTLED", settledAt: rows[0]!.effectiveAt }
    });
    assert.equal(update.count, rows.length);
    await journal(tx, rows, "settled", accounts.clearing, accounts.external);
    await tx.externalTransferEvent.createMany({ data: rows.map((row) => ({
      id: row.eventId, transferRequestId: row.id, provider: scope.provider, providerEventId: row.reference,
      eventType: "SETTLED", currency: scope.currency, amountMinor: row.amount, effectiveAt: row.effectiveAt,
      payload: { syntheticScenario: "independent-offsetting-statement" }, createdAt: row.effectiveAt, processedAt: row.effectiveAt
    })) });
  }, { timeout: 30_000 });
}
