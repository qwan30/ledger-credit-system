import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";
import { PaymentDispatchService } from "@/modules/payment-dispatch/payment-dispatch.service";
import { lockSettlementPeriod } from "./settlement-period.service";
import type { AssignmentInput, CaseFilters, ProposalInput } from "./settlement.schemas";

const safeRedriveCodes = new Set(["AWAITING_FIRST_SEND", "SUBMISSION_UNCERTAIN", "AWAITING_FINAL"]);

export function settlementActorId(context: RequestContext) {
  if (!context.actor) throw new AppException(401, "authentication_required", "Authentication is required.");
  return context.actor.actorId;
}

function missingCase(): never {
  throw new AppException(404, "settlement_case_not_found", "Settlement case was not found.");
}

@Injectable()
export class SettlementCasesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PaymentDispatchService) private readonly dispatch: PaymentDispatchService
  ) {}

  async list(filters: CaseFilters) {
    const { limit, periodId, status } = filters;
    const where = { ...(periodId ? { periodId } : {}), ...(status ? { status } : {}) };
    const [cases, exposure] = await Promise.all([
      this.prisma.settlementExceptionCase.findMany({ where, orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: limit }),
      this.prisma.settlementExceptionCase.groupBy({
        by: ["currency"], where: { ...where, status: where.status ?? { in: ["OPEN", "HELD"] } }, _sum: { exposureMinor: true }
      })
    ]);
    const now = Date.now();
    return {
      cases: cases.map((item) => ({ ...item, ageMs: Math.max(0, now - item.createdAt.getTime()), overdue: item.status !== "CLOSED" && now >= item.dueAt.getTime() })),
      exposureByCurrency: exposure.map(({ currency, _sum }) => ({ currency, exposureMinor: _sum?.exposureMinor ?? 0n }))
    };
  }

  async detail(id: string) {
    const exception = await this.prisma.settlementExceptionCase.findUnique({
      where: { id }, include: { decision: true, proposals: { orderBy: { createdAt: "desc" } } }
    });
    if (!exception) missingCase();
    const history = await this.audit.search({ resourceType: "settlement_case", resourceId: id, limit: 200 });
    return { ...exception, history };
  }

  assign(id: string, input: AssignmentInput, context: RequestContext) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockCase(tx, id);
      if (existing.status === "CLOSED") {
        throw new AppException(409, "settlement_case_closed", "The case closed before assignment.");
      }
      if (input.assignedActorId) {
        const assignee = await tx.authPrincipal.findFirst({
          where: { actorId: input.assignedActorId, status: "ACTIVE", roleBindings: { some: { role: { in: ["OPS", "ADMIN"] } } } }
        });
        if (!assignee) throw new AppException(400, "settlement_invalid_assignee", "Assignee must be an active Operations actor.");
      }
      if (existing.assignedActorId === input.assignedActorId) return existing;
      const changed = await tx.settlementExceptionCase.update({
        where: { id }, data: { assignedActorId: input.assignedActorId }
      });
      await this.audit.recordInTransaction(tx, context, {
        actionType: "settlement.case_assigned", resourceType: "settlement_case", resourceId: id,
        metadata: { from: existing.assignedActorId, to: input.assignedActorId, reason: input.reason }
      });
      return changed;
    });
  }

  propose(id: string, key: string, input: ProposalInput, context: RequestContext) {
    return this.prisma.$transaction(async (tx) => {
      const exception = await this.lockCase(tx, id);
      const proposedBy = settlementActorId(context);
      const existing = await tx.settlementProposal.findUnique({
        where: { caseId_proposedBy_proposalKey: { caseId: id, proposedBy, proposalKey: key } }
      });
      if (existing) {
        if (existing.action !== input.action || existing.reason !== input.reason) this.conflictingKey();
        return existing;
      }
      if (exception.status !== "OPEN") {
        throw new AppException(409, "settlement_case_not_open", "A proposal requires an open case.");
      }
      if (input.action === "REDRIVE" && (!safeRedriveCodes.has(exception.code) || exception.decision.intentIds.length !== 1)) {
        throw new AppException(409, "settlement_case_cannot_redrive", "Case evidence does not support redrive.");
      }
      const proposal = await tx.settlementProposal.create({
        data: { caseId: id, decisionId: exception.decisionId, ...input, proposedBy, proposalKey: key }
      });
      await this.audit.recordInTransaction(tx, context, {
        actionType: "settlement.case_action_proposed", resourceType: "settlement_case", resourceId: id,
        metadata: { proposalId: proposal.id, decisionId: proposal.decisionId, action: proposal.action }
      });
      return proposal;
    });
  }

  approve(id: string, proposalId: string, key: string, context: RequestContext) {
    return this.prisma.$transaction(async (tx) => {
      const exception = await this.lockCase(tx, id);
      const approvedBy = settlementActorId(context);
      const proposal = await tx.settlementProposal.findFirst({ where: { id: proposalId, caseId: id } });
      if (!proposal) throw new AppException(404, "settlement_proposal_not_found", "Settlement proposal was not found.");
      if (proposal.proposedBy === approvedBy) {
        throw new AppException(403, "settlement_self_approval", "A different actor must approve this proposal.");
      }
      const existing = await tx.settlementProposal.findUnique({
        where: { caseId_approvedBy_approvalKey: { caseId: id, approvedBy, approvalKey: key } }
      });
      if (existing) {
        if (existing.id !== proposalId) this.conflictingKey();
        return existing;
      }
      if (proposal.approvedAt || exception.status !== "OPEN" || exception.decisionId !== proposal.decisionId) {
        throw new AppException(409, "settlement_proposal_stale", "The case or its evidence changed after the proposal.");
      }
      if (proposal.action === "REDRIVE") {
        const previouslyApproved = await tx.settlementProposal.findFirst({
          where: { caseId: id, decisionId: proposal.decisionId, action: "REDRIVE", approvedAt: { not: null } }
        });
        const [intentId] = exception.decision.intentIds;
        if (previouslyApproved || !intentId || !safeRedriveCodes.has(exception.code)) {
          throw new AppException(409, "settlement_redrive_already_processed", "This decision has no new redrive action.");
        }
        await this.dispatch.redrive(tx, { intentId, kind: exception.period.kind });
      } else {
        await tx.settlementExceptionCase.update({ where: { id }, data: { status: "HELD" } });
      }
      const approved = await tx.settlementProposal.update({
        where: { id: proposalId }, data: { approvedBy, approvedAt: new Date(), approvalKey: key }
      });
      await this.audit.recordInTransaction(tx, context, {
        actionType: "settlement.case_action_approved", resourceType: "settlement_case", resourceId: id,
        metadata: { proposalId, decisionId: proposal.decisionId, action: proposal.action, proposedBy: proposal.proposedBy, approvedBy }
      });
      return approved;
    });
  }

  private async lockCase(tx: Prisma.TransactionClient, id: string) {
    const scope = await tx.settlementExceptionCase.findUnique({ where: { id }, select: { periodId: true } });
    if (!scope) missingCase();
    await lockSettlementPeriod(tx, scope.periodId);
    const current = await tx.settlementExceptionCase.findUnique({ where: { id }, include: { decision: true, period: true } });
    if (!current) missingCase();
    return current;
  }

  private conflictingKey(): never {
    throw new AppException(409, "settlement_idempotency_conflict", "This idempotency key already belongs to another request.");
  }
}
