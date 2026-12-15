import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import type { StatementInput } from "./settlement.schemas";
import { settlementHash } from "./settlement-serialization";
import type { SettlementScope } from "./settlement.types";

export async function lockSettlementPeriod(tx: Prisma.TransactionClient, id: string) {
  const [found] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM settlement_period WHERE id = ${id}::uuid FOR UPDATE`;
  if (!found) throw new AppException(404, "settlement_period_not_found", "Settlement period was not found.");
  return tx.settlementPeriod.findUniqueOrThrow({ where: { id } });
}

export function latestStatement(tx: Prisma.TransactionClient, periodId: string) {
  return tx.settlementStatement.findFirst({ where: { periodId }, orderBy: { revision: "desc" } });
}

function normalizedStatement(period: SettlementScope, input: StatementInput) {
  const rowIds = new Set<string>();
  const totals = { grossMinor: 0n, feeMinor: 0n, netMinor: 0n };
  const rows = input.rows.map((row) => {
    if (rowIds.has(row.externalRowId)) {
      throw new AppException(400, "statement_duplicate_row", "Statement contains duplicate external row identifiers.");
    }
    rowIds.add(row.externalRowId);
    if (row.currency !== period.currency || row.effectiveAt < period.startAt || row.effectiveAt >= period.cutoffAt) {
      throw new AppException(400, "statement_row_outside_period", "Every row must use the period currency and fall inside its cutoff window.");
    }
    const grossMinor = BigInt(row.grossMinor);
    const feeMinor = BigInt(row.feeMinor);
    const netMinor = BigInt(row.netMinor);
    if (grossMinor - feeMinor !== netMinor) {
      throw new AppException(400, "statement_row_arithmetic", "Statement gross minus fee must equal net for every row.");
    }
    totals.grossMinor += grossMinor;
    totals.feeMinor += feeMinor;
    totals.netMinor += netMinor;
    return { ...row, reference: row.reference ?? null, batchKey: row.batchKey ?? null, grossMinor, feeMinor, netMinor };
  }).sort((left, right) => left.externalRowId.localeCompare(right.externalRowId, "en"));

  if (rows.length !== input.control.rowCount || totals.grossMinor !== BigInt(input.control.grossMinor)
    || totals.feeMinor !== BigInt(input.control.feeMinor) || totals.netMinor !== BigInt(input.control.netMinor)) {
    throw new AppException(400, "statement_controls_mismatch", "Statement rows do not agree with the source control totals.");
  }
  return {
    rows, totals, checksum: settlementHash({
      schemaVersion: input.schemaVersion, sourceLabel: input.sourceLabel, complete: input.complete, rows
    })
  };
}

@Injectable()
export class SettlementPeriodService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService
  ) {}

  register(scope: SettlementScope, context: RequestContext) {
    return this.prisma.$transaction(async (tx) => {
      const scopeKey = JSON.stringify([scope.provider, scope.kind, scope.currency]);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
      const existing = await tx.settlementPeriod.findUnique({ where: { provider_kind_currency_startAt_cutoffAt: scope } });
      if (existing) return existing;
      const overlaps = await tx.settlementPeriod.count({
        where: { provider: scope.provider, kind: scope.kind, currency: scope.currency,
          startAt: { lt: scope.cutoffAt }, cutoffAt: { gt: scope.startAt } }
      });
      if (overlaps) throw new AppException(409, "settlement_period_overlap", "This provider, flow and currency already have an overlapping period.");
      const period = await tx.settlementPeriod.create({ data: { ...scope, status: "OPEN" } });
      await this.audit.recordInTransaction(tx, context, {
        actionType: "settlement.period_registered", resourceType: "settlement_period", resourceId: period.id,
        metadata: { provider: period.provider, kind: period.kind, currency: period.currency,
          startAt: period.startAt.toISOString(), cutoffAt: period.cutoffAt.toISOString() }
      });
      return period;
    });
  }

  importStatement(input: StatementInput, context: RequestContext) {
    return this.prisma.$transaction(async (tx) => {
      const period = await lockSettlementPeriod(tx, input.periodId);
      const { rows, totals, checksum } = normalizedStatement({ ...period, kind: period.kind as SettlementScope["kind"] }, input);
      const [sameFile, previous] = await Promise.all([
        tx.settlementStatement.findUnique({ where: { periodId_sourceFileId: { periodId: period.id, sourceFileId: input.sourceFileId } } }),
        latestStatement(tx, period.id)
      ]);
      if (sameFile) {
        if (sameFile.checksum !== checksum || (input.sourceChecksum && sameFile.sourceChecksum !== input.sourceChecksum)) {
          throw new AppException(409, "statement_file_conflict", "Source file identifier already belongs to different evidence.");
        }
        return sameFile;
      }
      if (previous?.checksum === checksum && !input.replacesStatementId) return previous;
      if (previous?.id !== input.replacesStatementId) {
        throw new AppException(409, "statement_revision_conflict", "A revision must explicitly replace the current statement.");
      }
      if (previous?.checksum === checksum) return previous;
      const record = await tx.settlementStatement.create({
        data: {
          periodId: period.id, revision: (previous?.revision ?? 0) + 1, previousId: previous?.id ?? null,
          sourceFileId: input.sourceFileId, sourceChecksum: input.sourceChecksum ?? null, sourceLabel: input.sourceLabel,
          schemaVersion: input.schemaVersion, checksum, complete: input.complete, rowCount: rows.length, ...totals,
          rows: { createMany: { data: rows } }
        }
      });
      await tx.settlementPeriod.update({ where: { id: period.id }, data: {
        status: period.status.startsWith("CLOSED") ? "REOPENED" : period.status, nextReconcileAt: new Date()
      } });
      await this.audit.recordInTransaction(tx, context, {
        actionType: "settlement.statement_imported", resourceType: "settlement_period", resourceId: period.id,
        metadata: { statementId: record.id, previousId: record.previousId, checksum, complete: record.complete, rowCount: record.rowCount }
      });
      return record;
    }, { timeout: 15000 });
  }

  list() {
    return this.prisma.settlementPeriod.findMany({
      take: 100, orderBy: [{ cutoffAt: "desc" }, { id: "desc" }],
      include: { statements: { orderBy: { revision: "desc" }, take: 1 }, closes: { orderBy: { createdAt: "desc" }, take: 1 } }
    });
  }

  async detail(id: string) {
    const period = await this.prisma.settlementPeriod.findUnique({
      where: { id }, include: {
        statements: { orderBy: { revision: "desc" }, take: 20 },
        runs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20 },
        closes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20 }
      }
    });
    if (!period) throw new AppException(404, "settlement_period_not_found", "Settlement period was not found.");
    return period;
  }
}
