-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "settlement_period" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "cutoffAt" TIMESTAMPTZ(3) NOT NULL,
    "sourceWatermark" BIGINT NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextReconcileAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_period_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_statement" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "previousId" UUID,
    "sourceFileId" TEXT NOT NULL,
    "sourceChecksum" TEXT,
    "sourceLabel" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "complete" BOOLEAN NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "grossMinor" BIGINT NOT NULL,
    "feeMinor" BIGINT NOT NULL,
    "netMinor" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_statement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_row" (
    "id" UUID NOT NULL,
    "statementId" UUID NOT NULL,
    "externalRowId" TEXT NOT NULL,
    "reference" TEXT,
    "batchKey" TEXT,
    "currency" TEXT NOT NULL,
    "grossMinor" BIGINT NOT NULL,
    "feeMinor" BIGINT NOT NULL,
    "netMinor" BIGINT NOT NULL,
    "effectiveAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "settlement_row_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_source_change" (
    "id" BIGSERIAL NOT NULL,
    "sourceTx" BIGINT NOT NULL DEFAULT txid_current(),
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "intentId" UUID NOT NULL,
    "reference" TEXT,
    "businessAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "settlement_source_change_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_run" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "statementId" UUID,
    "mode" TEXT NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "sourceWatermark" BIGINT NOT NULL,
    "keyCount" INTEGER NOT NULL,
    "changedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_decision_version" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "previousDecisionId" UUID,
    "key" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "intentIds" UUID[],
    "statementRowIds" UUID[],
    "references" TEXT[],
    "batchKeys" TEXT[],
    "exposureMinor" BIGINT NOT NULL,
    "caseDue" BOOLEAN NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_decision_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_decision_head" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "decisionId" UUID NOT NULL,

    CONSTRAINT "settlement_decision_head_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_exception_case" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "decisionId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "exposureMinor" BIGINT NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "assignedActorId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "settlement_exception_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_proposal" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "decisionId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "proposedBy" TEXT NOT NULL,
    "proposalKey" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMPTZ(3),
    "approvalKey" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_proposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_close_report" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "coverage" BOOLEAN NOT NULL,
    "totals" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_close_report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "settlement_period_provider_kind_createdAt_idx" ON "settlement_period"("provider", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "settlement_period_nextReconcileAt_idx" ON "settlement_period"("nextReconcileAt");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_period_provider_kind_currency_startAt_cutoffAt_key" ON "settlement_period"("provider", "kind", "currency", "startAt", "cutoffAt");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_statement_periodId_revision_key" ON "settlement_statement"("periodId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_statement_periodId_checksum_key" ON "settlement_statement"("periodId", "checksum");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_statement_periodId_sourceFileId_key" ON "settlement_statement"("periodId", "sourceFileId");

-- CreateIndex
CREATE INDEX "settlement_row_statementId_reference_idx" ON "settlement_row"("statementId", "reference");

-- CreateIndex
CREATE INDEX "settlement_row_statementId_batchKey_idx" ON "settlement_row"("statementId", "batchKey");

-- CreateIndex
CREATE INDEX "settlement_row_reference_idx" ON "settlement_row"("reference");

-- CreateIndex
CREATE INDEX "settlement_row_batchKey_idx" ON "settlement_row"("batchKey");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_row_statementId_externalRowId_key" ON "settlement_row"("statementId", "externalRowId");

-- CreateIndex
CREATE INDEX "settlement_source_change_provider_kind_sourceTx_idx" ON "settlement_source_change"("provider", "kind", "sourceTx");

-- CreateIndex
CREATE INDEX "settlement_source_change_intentId_sourceTx_idx" ON "settlement_source_change"("intentId", "sourceTx");

-- CreateIndex
CREATE INDEX "settlement_run_periodId_createdAt_idx" ON "settlement_run"("periodId", "createdAt");

-- CreateIndex
CREATE INDEX "settlement_decision_version_intentIds_idx" ON "settlement_decision_version" USING GIN ("intentIds");

-- CreateIndex
CREATE INDEX "settlement_decision_version_statementRowIds_idx" ON "settlement_decision_version" USING GIN ("statementRowIds");

-- CreateIndex
CREATE INDEX "settlement_decision_version_references_idx" ON "settlement_decision_version" USING GIN ("references");

-- CreateIndex
CREATE INDEX "settlement_decision_version_batchKeys_idx" ON "settlement_decision_version" USING GIN ("batchKeys");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_decision_version_runId_key_key" ON "settlement_decision_version"("runId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_decision_head_decisionId_key" ON "settlement_decision_head"("decisionId");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_decision_head_periodId_key_key" ON "settlement_decision_head"("periodId", "key");

-- CreateIndex
CREATE INDEX "settlement_exception_case_status_dueAt_idx" ON "settlement_exception_case"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_exception_case_periodId_key_key" ON "settlement_exception_case"("periodId", "key");

-- CreateIndex
CREATE INDEX "settlement_proposal_caseId_decisionId_action_idx" ON "settlement_proposal"("caseId", "decisionId", "action");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_proposal_caseId_proposedBy_proposalKey_key" ON "settlement_proposal"("caseId", "proposedBy", "proposalKey");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_proposal_caseId_approvedBy_approvalKey_key" ON "settlement_proposal"("caseId", "approvedBy", "approvalKey");

-- CreateIndex
CREATE INDEX "settlement_close_report_periodId_createdAt_idx" ON "settlement_close_report"("periodId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_close_report_periodId_actorId_idempotencyKey_key" ON "settlement_close_report"("periodId", "actorId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "settlement_statement" ADD CONSTRAINT "settlement_statement_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "settlement_period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_row" ADD CONSTRAINT "settlement_row_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "settlement_statement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_run" ADD CONSTRAINT "settlement_run_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "settlement_period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_run" ADD CONSTRAINT "settlement_run_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "settlement_statement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_decision_version" ADD CONSTRAINT "settlement_decision_version_runId_fkey" FOREIGN KEY ("runId") REFERENCES "settlement_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_decision_head" ADD CONSTRAINT "settlement_decision_head_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "settlement_period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_decision_head" ADD CONSTRAINT "settlement_decision_head_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "settlement_decision_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_exception_case" ADD CONSTRAINT "settlement_exception_case_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "settlement_period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_exception_case" ADD CONSTRAINT "settlement_exception_case_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "settlement_decision_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_proposal" ADD CONSTRAINT "settlement_proposal_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "settlement_exception_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_proposal" ADD CONSTRAINT "settlement_proposal_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "settlement_decision_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_close_report" ADD CONSTRAINT "settlement_close_report_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "settlement_period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_close_report" ADD CONSTRAINT "settlement_close_report_runId_fkey" FOREIGN KEY ("runId") REFERENCES "settlement_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "settlement_period"
  ADD CONSTRAINT "settlement_period_window_ck" CHECK ("startAt" < "cutoffAt"),
  ADD CONSTRAINT "settlement_period_kind_ck" CHECK (kind IN ('TRANSFER', 'MERCHANT_CAPTURE', 'MERCHANT_REFUND', 'MERCHANT_PAYOUT'));

ALTER TABLE "settlement_statement"
  ADD CONSTRAINT "settlement_statement_amount_ck" CHECK ("grossMinor" >= "feeMinor" AND "feeMinor" >= 0 AND "netMinor" = "grossMinor" - "feeMinor" AND "rowCount" >= 0),
  ADD CONSTRAINT "settlement_statement_previous_fk" FOREIGN KEY ("previousId") REFERENCES "settlement_statement" (id) ON DELETE RESTRICT;

ALTER TABLE "settlement_row"
  ADD CONSTRAINT "settlement_row_amount_ck" CHECK ("grossMinor" > 0 AND "grossMinor" >= "feeMinor" AND "feeMinor" >= 0 AND "netMinor" = "grossMinor" - "feeMinor");

ALTER TABLE "settlement_decision_version"
  ADD CONSTRAINT "settlement_decision_previous_fk" FOREIGN KEY ("previousDecisionId") REFERENCES "settlement_decision_version" (id) ON DELETE RESTRICT;

ALTER TABLE "settlement_proposal"
  ADD CONSTRAINT "settlement_proposal_approval_ck" CHECK (
    ("approvedBy" IS NULL AND "approvedAt" IS NULL AND "approvalKey" IS NULL)
    OR ("approvedBy" IS NOT NULL AND "approvedAt" IS NOT NULL AND "approvalKey" IS NOT NULL AND "approvedBy" <> "proposedBy")
  );

CREATE FUNCTION settlement_mark_transfer(p_intent uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO settlement_source_change (provider, kind, "intentId", reference, "businessAt")
  SELECT COALESCE(tr."externalRailProvider", 'simulator'), 'TRANSFER', tr.id, tr."externalReference",
    COALESCE(tr."settledAt", tr."createdAt") AT TIME ZONE 'UTC'
  FROM transfer_request tr
  WHERE tr.id = p_intent AND tr."transferType" = 'INTERBANK'
$$;

CREATE FUNCTION settlement_mark_merchant(p_intent uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO settlement_source_change (provider, kind, "intentId", reference, "businessAt")
  SELECT c.provider, c.kind::text, c.id, c.reference,
    COALESCE(c."providerEffectiveAt", c."createdAt")
  FROM merchant_payment_command c WHERE c.id = p_intent
$$;

CREATE FUNCTION settlement_track_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  payload jsonb := to_jsonb(NEW);
  prior jsonb := to_jsonb(OLD);
  journal_id uuid;
  intent_id uuid;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'transfer_request' THEN
      IF TG_OP = 'UPDATE' AND prior->>'transferType' = 'INTERBANK' THEN
        INSERT INTO settlement_source_change (provider, kind, "intentId", reference, "businessAt")
        VALUES (COALESCE(prior->>'externalRailProvider', 'simulator'), 'TRANSFER', (prior->>'id')::uuid, prior->>'externalReference',
          COALESCE(prior->>'settledAt', prior->>'createdAt')::timestamp AT TIME ZONE 'UTC');
      END IF;
      PERFORM settlement_mark_transfer((payload->>'id')::uuid);
    WHEN 'external_transfer_event' THEN
      PERFORM settlement_mark_transfer((payload->>'transferRequestId')::uuid);
    WHEN 'provider_event_conflict' THEN
      PERFORM settlement_mark_transfer((payload->>'intentId')::uuid);
      PERFORM settlement_mark_transfer((payload->>'existingIntentId')::uuid);
    WHEN 'merchant_payment_command' THEN
      IF TG_OP = 'UPDATE' THEN
        INSERT INTO settlement_source_change (provider, kind, "intentId", reference, "businessAt")
        VALUES (prior->>'provider', prior->>'kind', (prior->>'id')::uuid, prior->>'reference',
          COALESCE(prior->>'providerEffectiveAt', prior->>'createdAt')::timestamptz);
      END IF;
      PERFORM settlement_mark_merchant((payload->>'id')::uuid);
    WHEN 'merchant_payment_observation' THEN
      PERFORM settlement_mark_merchant((payload->>'commandId')::uuid);
    WHEN 'merchant_payment_observation_conflict' THEN
      SELECT o."commandId" INTO intent_id FROM merchant_payment_observation o WHERE o.id = (payload->>'observationId')::uuid;
      PERFORM settlement_mark_merchant(intent_id);
    WHEN 'payment_dispatch' THEN
      IF payload->>'kind' = 'TRANSFER' THEN
        PERFORM settlement_mark_transfer((payload->>'intentId')::uuid);
      ELSE
        PERFORM settlement_mark_merchant((payload->>'intentId')::uuid);
      END IF;
    WHEN 'journal_entry' THEN
      PERFORM settlement_mark_transfer((payload->>'transferRequestId')::uuid);
    WHEN 'posting' THEN
      journal_id := (payload->>'journalEntryId')::uuid;
      SELECT j."transferRequestId" INTO intent_id FROM journal_entry j WHERE j.id = journal_id;
      IF intent_id IS NOT NULL THEN
        PERFORM settlement_mark_transfer(intent_id);
      ELSE
        FOR intent_id IN SELECT c.id FROM merchant_payment_command c WHERE c."journalEntryId" = journal_id LOOP
          PERFORM settlement_mark_merchant(intent_id);
        END LOOP;
      END IF;
  END CASE;
  RETURN NEW;
END
$$;

CREATE TRIGGER settlement_transfer_change AFTER INSERT OR UPDATE OF "externalRailProvider", "externalReference", "status", "settledAt"
  ON "transfer_request" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_transfer_event_change AFTER INSERT OR UPDATE OF "processedAt"
  ON "external_transfer_event" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_provider_conflict_change AFTER INSERT
  ON "provider_event_conflict" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_merchant_command_change AFTER INSERT OR UPDATE OF "status", "providerEffectiveAt", "journalEntryId"
  ON "merchant_payment_command" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_merchant_observation_change AFTER INSERT OR UPDATE OF "processedAt"
  ON "merchant_payment_observation" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_merchant_conflict_change AFTER INSERT
  ON "merchant_payment_observation_conflict" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_dispatch_change AFTER INSERT OR UPDATE OF "status", "firstSendAt"
  ON "payment_dispatch" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_journal_change AFTER INSERT
  ON "journal_entry" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
CREATE TRIGGER settlement_posting_change AFTER INSERT
  ON "posting" FOR EACH ROW EXECUTE FUNCTION settlement_track_change();
