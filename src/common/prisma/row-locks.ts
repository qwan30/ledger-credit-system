import { Prisma } from "@prisma/client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function lockAccountsForUpdate(
  tx: Prisma.TransactionClient,
  accountIds: Iterable<string>
): Promise<void> {
  const sortedUniqueIds = [...new Set(accountIds)]
    .filter((id) => UUID_PATTERN.test(id))
    .sort();

  if (sortedUniqueIds.length === 0) {
    return;
  }

  const rawCapableTx = tx as { $executeRaw?: (query: Prisma.Sql) => Promise<unknown> };
  if (typeof rawCapableTx.$executeRaw !== "function") {
    return;
  }

  await rawCapableTx.$executeRaw(Prisma.sql`
    SELECT "id"
    FROM "account"
    WHERE "id" IN (${Prisma.join(sortedUniqueIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY "id" ASC
    FOR UPDATE
  `);
}
