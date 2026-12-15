ALTER TABLE "transfer_request"
  ADD COLUMN "dispatchRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "idempotencyActorScope" TEXT;
CREATE UNIQUE INDEX "transfer_request_idempotencyActorScope_idempotencyKey_key"
  ON "transfer_request" ("idempotencyActorScope", "idempotencyKey");
CREATE UNIQUE INDEX "transfer_request_legacy_idempotency_key"
  ON "transfer_request" ("idempotencyKey") WHERE "idempotencyActorScope" IS NULL;
DROP INDEX "transfer_request_idempotencyKey_key";

ALTER TABLE "journal_entry" ADD COLUMN "effectKey" TEXT;
CREATE UNIQUE INDEX "journal_entry_effectKey_key" ON "journal_entry" ("effectKey");

ALTER TABLE "external_transfer_event"
  ADD COLUMN "payloadHash" TEXT,
  ADD COLUMN "source" TEXT,
  ADD COLUMN "contractVersion" TEXT,
  ADD COLUMN "amountMinor" BIGINT,
  ADD COLUMN "currency" TEXT,
  ADD COLUMN "effectiveAt" TIMESTAMPTZ(3),
  ADD COLUMN "failureReason" TEXT,
  ADD COLUMN "applicationResult" TEXT;
CREATE INDEX "external_transfer_event_unprocessed_idx"
  ON "external_transfer_event" ("createdAt", "id")
  WHERE "payloadHash" IS NOT NULL AND "processedAt" IS NULL;

CREATE TYPE "PaymentDispatchStatus" AS ENUM ('READY', 'SENDING', 'UNKNOWN', 'ACKNOWLEDGED', 'FINAL', 'REVIEW');

CREATE TABLE "payment_dispatch" (
  "id" UUID PRIMARY KEY,
  "intentId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "contractVersion" TEXT NOT NULL,
  "status" "PaymentDispatchStatus" NOT NULL DEFAULT 'READY',
  "firstSendAt" TIMESTAMPTZ(3),
  "verificationDeadlineAt" TIMESTAMPTZ(3),
  "leaseVersion" INTEGER NOT NULL DEFAULT 0,
  "leaseExpiresAt" TIMESTAMPTZ(3),
  "nextActionAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "payment_dispatch_ready_unsent" CHECK ("status" <> 'READY' OR "firstSendAt" IS NULL)
);
CREATE UNIQUE INDEX "payment_dispatch_intentId_kind_key" ON "payment_dispatch" ("intentId", "kind");
CREATE UNIQUE INDEX "payment_dispatch_provider_reference_key" ON "payment_dispatch" ("provider", "reference");
CREATE INDEX "payment_dispatch_status_nextActionAt_id_idx" ON "payment_dispatch" ("status", "nextActionAt", "id");
CREATE INDEX "transfer_request_dispatch_required_idx" ON "transfer_request" ("createdAt", id)
  WHERE "dispatchRequired" AND status = 'PENDING_EXTERNAL';

CREATE TABLE "payment_dispatch_attempt" (
  "id" UUID PRIMARY KEY,
  "dispatchId" UUID NOT NULL REFERENCES "payment_dispatch" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "leaseVersion" INTEGER NOT NULL,
  "action" TEXT NOT NULL CHECK ("action" IN ('SUBMIT', 'QUERY')),
  "result" TEXT,
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(3)
);
CREATE INDEX "payment_dispatch_attempt_dispatchId_startedAt_idx" ON "payment_dispatch_attempt" ("dispatchId", "startedAt");

CREATE TABLE "provider_event_conflict" (
  "id" UUID PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "providerEventId" TEXT NOT NULL,
  "intentId" UUID NOT NULL,
  "existingIntentId" UUID NOT NULL,
  "receivedHash" TEXT NOT NULL,
  "existingHash" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT 'EVENT_ID_CONFLICT',
  "receivedPayload" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "provider_event_conflict_provider_event_intent_hash_key"
  ON "provider_event_conflict" ("provider", "providerEventId", "intentId", "receivedHash");
CREATE INDEX "provider_event_conflict_intentId_createdAt_idx" ON "provider_event_conflict" ("intentId", "createdAt");
CREATE INDEX "provider_event_conflict_existingIntentId_createdAt_idx" ON "provider_event_conflict" ("existingIntentId", "createdAt");

INSERT INTO "ledger_account" ("id", "category", "currency", "normalBalanceDirection")
SELECT gen_random_uuid(), 'EXTERNAL_SETTLEMENT', src.currency, 'CREDIT'
FROM (SELECT DISTINCT currency FROM "ledger_account" WHERE category = 'CLEARING') src
WHERE NOT EXISTS (
  SELECT 1 FROM "ledger_account" account WHERE account.currency = src.currency AND account.category = 'EXTERNAL_SETTLEMENT'
);
