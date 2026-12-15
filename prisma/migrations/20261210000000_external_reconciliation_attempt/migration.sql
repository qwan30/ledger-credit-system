ALTER TABLE "transfer_request" ADD COLUMN "lastExternalReconciliationAttemptAt" TIMESTAMP(3);

CREATE INDEX "transfer_request_reconciliation_idx"
    ON "transfer_request"("status", "lastExternalReconciliationAttemptAt", "createdAt");
