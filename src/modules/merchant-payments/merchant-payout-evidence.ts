import type { Prisma } from "@prisma/client";

export async function hasCurrentCaptureMatch(tx: Prisma.TransactionClient, captureId: string): Promise<boolean> {
  const [result] = await tx.$queryRaw<Array<{ eligible: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM settlement_decision_version decision
      JOIN settlement_decision_head head ON head."decisionId" = decision.id
      JOIN settlement_run run ON run.id = decision."runId"
      JOIN settlement_period period ON period.id = head."periodId"
      JOIN LATERAL (
        SELECT statement.id, statement.complete
        FROM settlement_statement statement
        WHERE statement."periodId" = period.id
        ORDER BY statement.revision DESC
        LIMIT 1
      ) current_statement ON current_statement.id = run."statementId"
      JOIN merchant_settlement_receipt receipt ON receipt."captureCommandId" = ${captureId}::uuid
      JOIN merchant_payment_command capture ON capture.id = receipt."captureCommandId"
      WHERE decision."intentIds" @> ARRAY[${captureId}::uuid]
        AND decision.code = 'MATCHED'
        AND period.kind = 'MERCHANT_CAPTURE'
        AND current_statement.complete
        AND NOT EXISTS (
          SELECT 1 FROM merchant_payment_observation observed
          WHERE observed."commandId" = capture.id
            AND (observed.disposition = 'CONFLICT'
              OR observed.currency <> capture.currency
              OR observed."amountMinor" <> capture."amountMinor"
              OR observed."feeMinor" <> capture."providerFeeMinor"
              OR observed.status = 'REJECTED')
        )
        AND NOT EXISTS (
          SELECT 1 FROM merchant_payment_observation_conflict conflict
          JOIN merchant_payment_observation observed ON observed.id = conflict."observationId"
          WHERE observed."commandId" = capture.id OR conflict."reportedReference" = capture.reference
        )
    ) AS eligible
  `;
  return result?.eligible === true;
}
