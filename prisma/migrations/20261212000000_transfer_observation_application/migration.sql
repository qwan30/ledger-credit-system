CREATE FUNCTION guard_transfer_observation_application() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."payloadHash" IS NOT NULL AND OLD."processedAt" IS NULL
      AND OLD."applicationResult" IS NULL AND NEW."processedAt" IS NOT NULL
      AND NEW."applicationResult" IN ('APPLIED', 'AMOUNT_OR_CURRENCY_MISMATCH', 'CONFLICTING_TERMINAL_OUTCOME')
      AND (to_jsonb(NEW) - ARRAY['processedAt', 'applicationResult'])
        = (to_jsonb(OLD) - ARRAY['processedAt', 'applicationResult']) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Transfer observation evidence is immutable and application can only be recorded once';
END;
$$;

CREATE OR REPLACE TRIGGER external_transfer_event_append_only
BEFORE UPDATE OR DELETE ON "external_transfer_event"
FOR EACH ROW EXECUTE FUNCTION guard_transfer_observation_application();
