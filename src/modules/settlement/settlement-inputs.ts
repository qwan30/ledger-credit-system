import type { Prisma, SettlementPeriod, SettlementStatement } from "@prisma/client";

import { getMerchantSettlementFacts } from "@/modules/merchant-payments/merchant-settlement-facts";

import { ordered } from "./settlement-serialization";
import type { SettlementFact, SettlementScope, SettlementSelection, StatementLeg } from "./settlement.types";
import { getTransferSettlementFacts } from "./transfer-settlement-facts";

const headWithDecision = { decision: true } as const;
type Head = Prisma.SettlementDecisionHeadGetPayload<{ include: typeof headWithDecision }>;

export interface ReconciliationInputs {
  facts: SettlementFact[];
  rows: StatementLeg[];
  heads: Head[];
  sourceWatermark: bigint;
  mode: "FULL" | "INCREMENTAL";
}

const groupKeys = (heads: Head[]) => ({
  intentIds: ordered(heads.flatMap(({ decision }) => decision.intentIds)),
  references: ordered(heads.flatMap(({ decision }) => decision.references)),
  batchKeys: ordered(heads.flatMap(({ decision }) => decision.batchKeys)),
  rowIds: ordered(heads.flatMap(({ decision }) => decision.statementRowIds))
});

function rowsBelongTo(fact: SettlementFact, rows: { references: Set<string>; batchKeys: Set<string> }) {
  return (!!fact.reference && rows.references.has(fact.reference)) || (!!fact.batchKey && rows.batchKeys.has(fact.batchKey));
}

export async function readReconciliationInputs(
  tx: Prisma.TransactionClient,
  period: SettlementPeriod,
  statement: SettlementStatement | null,
  now: Date,
  requestedMode: ReconciliationInputs["mode"]
): Promise<ReconciliationInputs> {
  const [snapshot] = await tx.$queryRaw<Array<{ watermark: bigint }>>`
    SELECT txid_snapshot_xmin(txid_current_snapshot())::bigint AS watermark
  `;
  const sourceWatermark = snapshot!.watermark;
  const latestRun = await tx.settlementRun.findFirst({
    where: { periodId: period.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { statementId: true }
  });
  const mode = latestRun ? requestedMode : "FULL";
  const scope: SettlementScope = { ...period, kind: period.kind as SettlementScope["kind"] };
  const source = scope.kind === "TRANSFER" ? getTransferSettlementFacts : getMerchantSettlementFacts;
  let facts: SettlementFact[];
  let rows: StatementLeg[] = [];
  let heads: Head[];

  if (mode === "FULL") {
    [heads, rows, facts] = await Promise.all([
      tx.settlementDecisionHead.findMany({ where: { periodId: period.id }, include: headWithDecision }),
      statement ? tx.settlementRow.findMany({ where: { statementId: statement.id }, orderBy: { externalRowId: "asc" } }) : [],
      source(tx, scope)
    ]);
    const extra = await source(tx, scope, {
      references: ordered(rows.map((row) => row.reference)), batchKeys: ordered(rows.map((row) => row.batchKey))
    });
    facts.push(...extra);
  } else {
    const statementChanged = latestRun?.statementId !== (statement?.id ?? null);
    const [changes, dueHeads, revisedRows] = await Promise.all([
      tx.$queryRaw<Array<{ intentId: string; reference: string | null }>>`
        SELECT DISTINCT c."intentId", c.reference
        FROM settlement_source_change c
        WHERE c.provider = ${period.provider} AND c.kind = ${period.kind}
          AND c."sourceTx" >= ${period.sourceWatermark} AND c."sourceTx" < ${sourceWatermark}
          AND (
            (c."businessAt" >= ${period.startAt} AND c."businessAt" < ${period.cutoffAt})
            OR EXISTS (
              SELECT 1 FROM settlement_decision_head h
              JOIN settlement_decision_version d ON d.id = h."decisionId"
              WHERE h."periodId" = ${period.id}::uuid
                AND (d."intentIds" @> ARRAY[c."intentId"] OR d.references @> ARRAY[c.reference])
            )
            OR EXISTS (
              SELECT 1 FROM settlement_row r WHERE r."statementId" = ${statement?.id ?? null}::uuid AND r.reference = c.reference
            )
          )
        ORDER BY c."intentId", c.reference
      `,
      tx.settlementDecisionHead.findMany({
        where: { periodId: period.id, decision: { caseDue: false, dueAt: { lte: now }, code: { notIn: ["MATCHED", "CLEARED_REJECTION", "SUPERSEDED"] } } },
        include: headWithDecision
      }),
      statementChanged ? tx.settlementRow.findMany({
        where: { statementId: { in: ordered([statement?.id, latestRun?.statementId]) } },
        orderBy: { externalRowId: "asc" }
      }) : []
    ]);

    const due = groupKeys(dueHeads);
    let keys = {
      intentIds: ordered([...changes.map(({ intentId }) => intentId), ...due.intentIds]),
      references: ordered([...changes.map(({ reference }) => reference), ...due.references, ...revisedRows.map(({ reference }) => reference)]),
      batchKeys: ordered([...due.batchKeys, ...revisedRows.map(({ batchKey }) => batchKey)]),
      rowIds: ordered([...due.rowIds, ...revisedRows.map(({ id }) => id)])
    };
    const byId = new Map(dueHeads.map((head) => [head.id, head]));
    for (;;) {
      const [touched, relevant, candidateFacts] = await Promise.all([
        affectedHeads(tx, period.id, keys),
        statement ? tx.settlementRow.findMany({ where: {
          statementId: statement.id,
          OR: [{ reference: { in: keys.references } }, { batchKey: { in: keys.batchKeys } }, { id: { in: keys.rowIds } }]
        }, orderBy: { externalRowId: "asc" } }) : [],
        source(tx, scope, keys)
      ]);
      for (const head of touched) byId.set(head.id, head);
      rows = relevant;
      facts = candidateFacts;
      const group = groupKeys([...byId.values()]);
      const expanded = {
        intentIds: ordered([...keys.intentIds, ...group.intentIds, ...facts.map(({ intentId }) => intentId)]),
        references: ordered([...keys.references, ...group.references, ...rows.map(({ reference }) => reference), ...facts.map(({ reference }) => reference)]),
        batchKeys: ordered([...keys.batchKeys, ...group.batchKeys, ...rows.map(({ batchKey }) => batchKey), ...facts.map(({ batchKey }) => batchKey)]),
        rowIds: ordered([...keys.rowIds, ...group.rowIds, ...rows.map(({ id }) => id)])
      };
      if (expanded.intentIds.length === keys.intentIds.length && expanded.references.length === keys.references.length
        && expanded.batchKeys.length === keys.batchKeys.length && expanded.rowIds.length === keys.rowIds.length) break;
      keys = expanded;
    }
    heads = [...byId.values()];
  }

  const rowKeys = { references: new Set(ordered(rows.map(({ reference }) => reference))),
    batchKeys: new Set(ordered(rows.map(({ batchKey }) => batchKey))) };
  const uniqueFacts = [...new Map(facts.map((fact) => [fact.intentId, fact])).values()];
  const qualifiedFacts = uniqueFacts.filter((fact) =>
    (fact.currency === scope.currency && fact.businessAt >= scope.startAt && fact.businessAt < scope.cutoffAt) || rowsBelongTo(fact, rowKeys)
  );
  return { facts: qualifiedFacts, rows, heads, mode, sourceWatermark };
}

function affectedHeads(tx: Prisma.TransactionClient, periodId: string, keys: Required<SettlementSelection> & { rowIds: string[] }) {
  return tx.settlementDecisionHead.findMany({
    where: {
      periodId,
      decision: { OR: [
        { intentIds: { hasSome: keys.intentIds } }, { references: { hasSome: keys.references } },
        { batchKeys: { hasSome: keys.batchKeys } }, { statementRowIds: { hasSome: keys.rowIds } }
      ] }
    },
    include: headWithDecision
  });
}
