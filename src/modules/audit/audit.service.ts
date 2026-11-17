import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import type { RequestContext } from "@/common/http/request-context";
import { PrismaService } from "@/common/prisma/prisma.service";

export interface AuditRecordInput {
  actionType: string;
  resourceType: string;
  resourceId: string;
  metadata?: Prisma.InputJsonValue;
}

const DEFAULT_AUDIT_SEARCH_LIMIT = 50;
const MAX_AUDIT_SEARCH_LIMIT = 200;

@Injectable()
export class AuditService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async record(context: RequestContext | undefined, input: AuditRecordInput): Promise<void> {
    await this.prisma.auditEvent.create({
      data: this.buildAuditData(context, input)
    });
  }

  async recordInTransaction(
    tx: Prisma.TransactionClient,
    context: RequestContext | undefined,
    input: AuditRecordInput
  ): Promise<void> {
    await tx.auditEvent.create({
      data: this.buildAuditData(context, input)
    });
  }

  async search(filters: {
    resourceType?: string;
    resourceId?: string;
    correlationId?: string;
    idempotencyKey?: string;
    limit?: number;
  }) {
    const normalizedLimit =
      typeof filters.limit === "number" && Number.isFinite(filters.limit)
        ? Math.min(Math.max(1, Math.trunc(filters.limit)), MAX_AUDIT_SEARCH_LIMIT)
        : DEFAULT_AUDIT_SEARCH_LIMIT;

    return this.prisma.auditEvent.findMany({
      where: {
        ...(filters.resourceType ? { resourceType: filters.resourceType } : {}),
        ...(filters.resourceId ? { resourceId: filters.resourceId } : {}),
        ...(filters.correlationId ? { correlationId: filters.correlationId } : {}),
        ...(filters.idempotencyKey ? { idempotencyKey: filters.idempotencyKey } : {})
      },
      orderBy: {
        occurredAt: "desc"
      },
      take: normalizedLimit
    });
  }

  private buildAuditData(context: RequestContext | undefined, input: AuditRecordInput) {
    return {
      actorType: context?.actor?.actorType ?? "SYSTEM",
      actorId: context?.actor?.actorId ?? null,
      actionType: input.actionType,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      correlationId: context?.correlationId ?? null,
      idempotencyKey: context?.idempotencyKey ?? null,
      metadata: input.metadata ?? {}
    };
  }
}
