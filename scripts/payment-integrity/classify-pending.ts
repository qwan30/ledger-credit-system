import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const snapshot = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return tx.$queryRaw<Array<{
      intentId: string;
      provider: string | null;
      reference: string | null;
      amountMinor: bigint;
      currency: string;
      decision: string;
      acknowledgement: boolean;
      leaseExpiresAt: Date | null;
    }>>`
      SELECT t.id AS "intentId", t."externalRailProvider" AS provider, t."externalReference" AS reference,
             t."amountMinor", t.currency, evidence.acknowledgement, d."leaseExpiresAt",
             CASE
               WHEN d."leaseExpiresAt" > CURRENT_TIMESTAMP THEN 'ACTIVE_LEASE'
               WHEN d.status = 'READY' AND d."firstSendAt" IS NULL THEN 'FIRST_SEND'
               WHEN d.status = 'REVIEW' THEN 'OPS_REVIEW'
               WHEN evidence.acknowledgement OR d.status = 'ACKNOWLEDGED' THEN 'CHECK_FINAL'
               WHEN d.id IS NULL AND t."dispatchRequired" THEN 'MISSING_REQUIRED_WORK'
               WHEN d.id IS NULL THEN 'HISTORICAL_RECEIPT_UNCERTAIN'
               ELSE 'CHECK_RECEIPT'
             END AS decision
      FROM transfer_request t
      LEFT JOIN payment_dispatch d ON d."intentId" = t.id AND d.kind = 'TRANSFER'
      CROSS JOIN LATERAL (
        SELECT EXISTS (
          SELECT 1 FROM external_transfer_event e
          WHERE e."transferRequestId" = t.id AND e."eventType" = 'ACKNOWLEDGED'
            AND e.provider = COALESCE(t."externalRailProvider", 'simulator')
        ) AS acknowledgement
      ) evidence
      WHERE t."transferType" = 'INTERBANK' AND t.status = 'PENDING_EXTERNAL'
      ORDER BY t."createdAt", t.id
    `;
  }, { isolationLevel: "RepeatableRead" });

  const counts: Record<string, number> = {};
  for (const row of snapshot) {
    counts[row.decision] = (counts[row.decision] ?? 0) + 1;
    console.log(JSON.stringify({ ...row, amountMinor: row.amountMinor.toString() }));
  }
  console.error(JSON.stringify({ pending: snapshot.length, counts }));
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
