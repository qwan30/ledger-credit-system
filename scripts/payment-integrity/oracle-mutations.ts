import type { PrismaClient } from "@prisma/client";

export async function omitOutboxAtCommit(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`
    CREATE FUNCTION fixture_omit_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      DELETE FROM payment_dispatch WHERE id = NEW.id;
      RETURN NULL;
    END;
    $$
  `;
  await prisma.$executeRaw`
    CREATE CONSTRAINT TRIGGER fixture_omit_outbox
    AFTER INSERT ON payment_dispatch DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.kind = 'TRANSFER')
    EXECUTE FUNCTION fixture_omit_outbox()
  `;
}

export async function duplicateBalancedJournalAtCommit(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`
    CREATE FUNCTION fixture_duplicate_initiation() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE duplicate_journal uuid := gen_random_uuid();
    BEGIN
      INSERT INTO journal_entry
        (id, "transferRequestId", "effectiveAt", "sourceOperationType", "effectKey", "correlationId", "idempotencyKey")
      VALUES
        (duplicate_journal, NEW."transferRequestId", NEW."effectiveAt", NEW."sourceOperationType",
          'fixture-duplicate:' || NEW."effectKey", NEW."correlationId", NEW."idempotencyKey");

      WITH copied AS (
        INSERT INTO posting (id, "journalEntryId", "ledgerAccountId", "amountMinor", currency, direction)
        SELECT gen_random_uuid(), duplicate_journal, "ledgerAccountId", "amountMinor", currency, direction
        FROM posting WHERE "journalEntryId" = NEW.id
        RETURNING *
      ), customer_projection AS (
        UPDATE balance_projection AS projection
        SET "currentMinor" = projection."currentMinor" - copied."amountMinor",
            "journalEntryId" = duplicate_journal,
            "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
        FROM copied JOIN ledger_account AS ledger ON ledger.id = copied."ledgerAccountId"
        WHERE projection."accountId" = ledger."accountId" AND copied.direction = 'DEBIT'
        RETURNING projection."accountId", projection."currentMinor", copied.id AS "postingId",
          copied."amountMinor", copied.currency, copied.direction
      )
      INSERT INTO account_statement_projection
        (id, "accountId", "journalEntryId", "postingId", "effectiveAt", "amountMinor", currency, direction, "runningBalanceMinor")
      SELECT gen_random_uuid(), "accountId", duplicate_journal, "postingId", NEW."effectiveAt",
        "amountMinor", currency, direction, "currentMinor"
      FROM customer_projection;
      RETURN NULL;
    END;
    $$
  `;
  await prisma.$executeRaw`
    CREATE CONSTRAINT TRIGGER fixture_duplicate_initiation
    AFTER INSERT ON journal_entry DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (
      NEW."sourceOperationType" = 'INTERBANK_TRANSFER_INITIATED' AND
      NEW."effectKey" NOT LIKE 'fixture-duplicate:%'
    )
    EXECUTE FUNCTION fixture_duplicate_initiation()
  `;
}
