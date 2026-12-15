ALTER TABLE payment_dispatch ADD COLUMN "acknowledgedAt" TIMESTAMPTZ(3);

UPDATE payment_dispatch d
SET "acknowledgedAt" = source.at
FROM (
  SELECT "transferRequestId" AS "intentId", MIN("createdAt") AT TIME ZONE 'UTC' AS at, provider
  FROM external_transfer_event
  WHERE "eventType" = 'ACKNOWLEDGED' AND "processedAt" IS NOT NULL
    AND ("applicationResult" IS NULL OR "applicationResult" = 'APPLIED')
  GROUP BY "transferRequestId", provider
) source
WHERE d.kind = 'TRANSFER' AND d."intentId" = source."intentId" AND d.provider = source.provider;

UPDATE payment_dispatch d
SET "acknowledgedAt" = source.at
FROM (
  SELECT "commandId", MIN("receivedAt") AS at
  FROM merchant_payment_observation
  WHERE status = 'ACKNOWLEDGED' AND disposition = 'APPLIED'
  GROUP BY "commandId"
) source
WHERE d.kind IN ('MERCHANT_CAPTURE', 'MERCHANT_REFUND', 'MERCHANT_PAYOUT') AND d."intentId" = source."commandId";

UPDATE payment_dispatch SET "acknowledgedAt" = "updatedAt"
WHERE status = 'ACKNOWLEDGED' AND "acknowledgedAt" IS NULL;
