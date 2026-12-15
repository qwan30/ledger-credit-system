ALTER TYPE "LedgerAccountCategory" ADD VALUE 'MERCHANT_RECEIVABLE';
ALTER TYPE "LedgerAccountCategory" ADD VALUE 'MERCHANT_PAYABLE';
ALTER TYPE "LedgerAccountCategory" ADD VALUE 'MERCHANT_BANK_CASH';
ALTER TYPE "LedgerAccountCategory" ADD VALUE 'MERCHANT_PROCESSING_EXPENSE';
ALTER TYPE "LedgerAccountCategory" ADD VALUE 'MERCHANT_REFUND_RECEIVABLE';

CREATE TYPE "MerchantPaymentOrderStatus" AS ENUM ('CAPTURE_PENDING','CAPTURED','FAILED');
CREATE TYPE "MerchantPaymentCommandKind" AS ENUM ('MERCHANT_CAPTURE','MERCHANT_REFUND','MERCHANT_PAYOUT');
CREATE TYPE "MerchantPaymentCommandStatus" AS ENUM ('PENDING','ACKNOWLEDGED','SETTLED','REJECTED');
CREATE TYPE "MerchantObservationSource" AS ENUM ('SUBMIT','QUERY','CALLBACK');
CREATE TYPE "MerchantObservationDisposition" AS ENUM ('APPLIED','STALE','CONFLICT');

CREATE TABLE "merchant_payment_order" (
  "id" UUID NOT NULL PRIMARY KEY,
  "merchantActorId" UUID NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "status" "MerchantPaymentOrderStatus" NOT NULL DEFAULT 'CAPTURE_PENDING',
  "correlationId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "merchant_payment_order_merchantActorId_createdAt_idx"
  ON "merchant_payment_order"("merchantActorId","createdAt");

CREATE TABLE "merchant_payment_command" (
  "id" UUID NOT NULL PRIMARY KEY,
  "orderId" UUID NOT NULL REFERENCES "merchant_payment_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "kind" "MerchantPaymentCommandKind" NOT NULL,
  "provider" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "contractVersion" TEXT NOT NULL,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "currency" VARCHAR(3) NOT NULL,
  "providerFeeMinor" BIGINT NOT NULL DEFAULT 0 CHECK ("providerFeeMinor" >= 0 AND "providerFeeMinor" < "amountMinor"),
  "refundAfterPayout" BOOLEAN NOT NULL DEFAULT false,
  "status" "MerchantPaymentCommandStatus" NOT NULL DEFAULT 'PENDING',
  "providerEffectiveAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "journalEntryId" UUID REFERENCES "journal_entry"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "merchant_payment_command_effect" CHECK (
    ("status" = 'SETTLED') = ("journalEntryId" IS NOT NULL) AND
    ("status" IN ('SETTLED','REJECTED')) = ("providerEffectiveAt" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "merchant_payment_command_reference_key" ON "merchant_payment_command"("reference");
CREATE UNIQUE INDEX "merchant_payment_command_journalEntryId_key" ON "merchant_payment_command"("journalEntryId");
CREATE UNIQUE INDEX "merchant_payment_command_one_capture" ON "merchant_payment_command"("orderId")
  WHERE "kind" = 'MERCHANT_CAPTURE';
CREATE UNIQUE INDEX "merchant_payment_command_one_active_payout" ON "merchant_payment_command"("orderId")
  WHERE "kind" = 'MERCHANT_PAYOUT' AND "status" <> 'REJECTED';
CREATE INDEX "merchant_payment_command_orderId_kind_status_idx"
  ON "merchant_payment_command"("orderId","kind","status");
CREATE INDEX "merchant_payment_command_provider_kind_currency_createdAt_idx"
  ON "merchant_payment_command"("provider","kind","currency","createdAt");
CREATE INDEX "merchant_payment_command_provider_kind_currency_providerEffe_idx"
  ON "merchant_payment_command"("provider","kind","currency","providerEffectiveAt");

CREATE TABLE "merchant_payment_observation" (
  "id" UUID NOT NULL PRIMARY KEY,
  "commandId" UUID NOT NULL REFERENCES "merchant_payment_command"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "provider" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "source" "MerchantObservationSource" NOT NULL,
  "status" "MerchantPaymentCommandStatus" NOT NULL CHECK ("status" <> 'PENDING'),
  "currency" VARCHAR(3) NOT NULL,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "feeMinor" BIGINT NOT NULL CHECK ("feeMinor" >= 0),
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "disposition" "MerchantObservationDisposition",
  CHECK (("processedAt" IS NULL) = ("disposition" IS NULL))
);
CREATE UNIQUE INDEX "merchant_payment_observation_provider_eventId_key" ON "merchant_payment_observation"("provider","eventId");
CREATE INDEX "merchant_payment_observation_processedAt_receivedAt_idx" ON "merchant_payment_observation"("processedAt","receivedAt");
CREATE INDEX "merchant_payment_observation_commandId_receivedAt_idx" ON "merchant_payment_observation"("commandId","receivedAt");

CREATE TABLE "merchant_payment_observation_conflict" (
  "id" UUID NOT NULL PRIMARY KEY,
  "observationId" UUID NOT NULL REFERENCES "merchant_payment_observation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reportedReference" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "merchant_payment_observation_conflict_observationId_payloadH_key"
  ON "merchant_payment_observation_conflict"("observationId","payloadHash");

CREATE TABLE "merchant_settlement_receipt" (
  "id" UUID NOT NULL PRIMARY KEY,
  "captureCommandId" UUID NOT NULL REFERENCES "merchant_payment_command"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "statementRowId" UUID NOT NULL,
  "statementRowIds" UUID[] NOT NULL,
  "grossMinor" BIGINT NOT NULL CHECK ("grossMinor" > 0),
  "feeMinor" BIGINT NOT NULL CHECK ("feeMinor" >= 0),
  "netMinor" BIGINT NOT NULL CHECK ("netMinor" > 0),
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "journalEntryId" UUID NOT NULL REFERENCES "journal_entry"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK ("grossMinor" = "netMinor" + "feeMinor"),
  CHECK ("statementRowId" = ANY ("statementRowIds"))
);
CREATE UNIQUE INDEX "merchant_settlement_receipt_captureCommandId_key" ON "merchant_settlement_receipt"("captureCommandId");
CREATE UNIQUE INDEX "merchant_settlement_receipt_journalEntryId_key" ON "merchant_settlement_receipt"("journalEntryId");
