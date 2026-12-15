import { createHash } from "node:crypto";
import { PrismaClient, Prisma } from "@prisma/client";

const tables = [
  "transfer_request", "journal_entry", "posting", "balance_projection",
  "external_transfer_event", "payment_dispatch", "payment_dispatch_attempt",
  "merchant_payment_order", "merchant_payment_command", "merchant_payment_observation",
  "settlement_period", "settlement_statement", "settlement_row", "settlement_decision_version",
  "settlement_exception_case", "settlement_close_report"
] as const;

const prisma = new PrismaClient();

async function main() {
  const inventory = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const result: Array<{ table: string; rows: number; sha256: string }> = [];
    for (const table of tables) {
      const rows = await tx.$queryRaw<Array<{ data: string }>>`
        SELECT to_jsonb(row)::text AS data FROM ${Prisma.raw(`"${table}"`)} AS row ORDER BY to_jsonb(row)::text
      `;
      const digest = createHash("sha256");
      for (const { data } of rows) digest.update(data).update("\n");
      result.push({ table, rows: rows.length, sha256: digest.digest("hex") });
    }
    return result;
  }, { isolationLevel: "RepeatableRead", timeout: 60_000 });
  console.log(JSON.stringify(inventory, null, 2));
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
