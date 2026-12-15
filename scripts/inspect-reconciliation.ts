import { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { readReconciliationEvidence } from "../src/modules/transfers/reconciliation-evidence";

async function main(): Promise<void> {
  const transferId = z.string().uuid().safeParse(process.argv[2]);
  if (!transferId.success) {
    throw new Error("Usage: npx tsx scripts/inspect-reconciliation.ts <transfer UUID>");
  }

  const prisma = new PrismaClient();
  try {
    const provider = process.env.EXTERNAL_RAIL_DEFAULT_PROVIDER?.trim() ?? "simulator";
    const result = await readReconciliationEvidence(prisma, transferId.data, provider);
    if (!result) throw new Error("Interbank transfer was not found.");
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unable to inspect reconciliation.");
  process.exitCode = 1;
});
