CREATE OR REPLACE FUNCTION settlement_track_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  source_row jsonb := to_jsonb(NEW);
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
      PERFORM settlement_mark_transfer((source_row->>'id')::uuid);
    WHEN 'external_transfer_event' THEN
      PERFORM settlement_mark_transfer((source_row->>'transferRequestId')::uuid);
    WHEN 'provider_event_conflict' THEN
      PERFORM settlement_mark_transfer((source_row->>'intentId')::uuid);
      PERFORM settlement_mark_transfer((source_row->>'existingIntentId')::uuid);
    WHEN 'merchant_payment_command' THEN
      IF TG_OP = 'UPDATE' THEN
        INSERT INTO settlement_source_change (provider, kind, "intentId", reference, "businessAt")
        VALUES (prior->>'provider', prior->>'kind', (prior->>'id')::uuid, prior->>'reference',
          COALESCE(prior->>'providerEffectiveAt', prior->>'createdAt')::timestamptz);
      END IF;
      PERFORM settlement_mark_merchant((source_row->>'id')::uuid);
    WHEN 'merchant_payment_observation' THEN
      PERFORM settlement_mark_merchant((source_row->>'commandId')::uuid);
    WHEN 'merchant_payment_observation_conflict' THEN
      SELECT o."commandId" INTO intent_id FROM merchant_payment_observation o WHERE o.id = (source_row->>'observationId')::uuid;
      PERFORM settlement_mark_merchant(intent_id);
    WHEN 'payment_dispatch' THEN
      IF source_row->>'kind' = 'TRANSFER' THEN
        PERFORM settlement_mark_transfer((source_row->>'intentId')::uuid);
      ELSE
        PERFORM settlement_mark_merchant((source_row->>'intentId')::uuid);
      END IF;
    WHEN 'journal_entry' THEN
      PERFORM settlement_mark_transfer((source_row->>'transferRequestId')::uuid);
    WHEN 'posting' THEN
      journal_id := (source_row->>'journalEntryId')::uuid;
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
