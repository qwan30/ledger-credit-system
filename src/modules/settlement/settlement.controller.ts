import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";

import { Roles } from "@/common/auth/roles.decorator";
import { parseSchema } from "@/common/http/parse-schema";
import { getRequestContext } from "@/common/http/request-context";
import { SettlementCasesService, settlementActorId } from "./settlement-cases.service";
import { SettlementPeriodService } from "./settlement-period.service";
import { SettlementReconciliationService } from "./settlement-reconciliation.service";
import { approvalParams, assignSchema, caseParams, caseQuerySchema, idempotencyKeySchema, periodParams,
  periodSchema, proposalSchema, reconcileSchema, statementSchema, timelineQuerySchema } from "./settlement.schemas";
import { settlementJson } from "./settlement-serialization";
import { SettlementTimelineService } from "./settlement-timeline.service";

@Controller("ops/settlement")
@Roles("OPS", "ADMIN", "AUDITOR")
export class SettlementController {
  constructor(
    @Inject(SettlementPeriodService) private readonly periods: SettlementPeriodService,
    @Inject(SettlementReconciliationService) private readonly reconciliation: SettlementReconciliationService,
    @Inject(SettlementCasesService) private readonly cases: SettlementCasesService,
    @Inject(SettlementTimelineService) private readonly timelineService: SettlementTimelineService
  ) {}

  @Get("periods")
  @Header("Cache-Control", "no-store")
  async listPeriods() {
    return { data: settlementJson(await this.periods.list()) };
  }

  @Get("periods/:periodId")
  @Header("Cache-Control", "no-store")
  async getPeriod(@Param() params: unknown) {
    return { data: settlementJson(await this.periods.detail(parseSchema(periodParams, params).periodId)) };
  }

  @Post("periods")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async register(@Body() body: unknown, @Req() request: FastifyRequest) {
    return { data: settlementJson(await this.periods.register(parseSchema(periodSchema, body), getRequestContext(request))) };
  }

  @Post("statements")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async importStatement(@Body() body: unknown, @Req() request: FastifyRequest) {
    return { data: settlementJson(await this.periods.importStatement(parseSchema(statementSchema, body), getRequestContext(request))) };
  }

  @Post("periods/:periodId/reconcile")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async reconcile(@Param() params: unknown, @Body() body: unknown, @Req() request: FastifyRequest) {
    const { periodId } = parseSchema(periodParams, params);
    const { mode } = parseSchema(reconcileSchema, body ?? {});
    return { data: settlementJson(await this.reconciliation.reconcile(periodId, mode, getRequestContext(request))) };
  }

  @Post("periods/:periodId/close")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async close(@Param() params: unknown, @Req() request: FastifyRequest) {
    const { periodId } = parseSchema(periodParams, params);
    const context = getRequestContext(request);
    return { data: settlementJson(await this.reconciliation.close(periodId, settlementActorId(context),
      parseSchema(idempotencyKeySchema, context.idempotencyKey), context)) };
  }

  @Get("cases")
  @Header("Cache-Control", "no-store")
  async listCases(@Query() query: unknown) {
    return { data: settlementJson(await this.cases.list(parseSchema(caseQuerySchema, query))) };
  }

  @Get("cases/:caseId")
  @Header("Cache-Control", "no-store")
  async getCase(@Param() params: unknown) {
    return { data: settlementJson(await this.cases.detail(parseSchema(caseParams, params).caseId)) };
  }

  @Post("cases/:caseId/assign")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async assign(@Param() params: unknown, @Body() body: unknown, @Req() request: FastifyRequest) {
    const { caseId } = parseSchema(caseParams, params);
    return { data: settlementJson(await this.cases.assign(caseId, parseSchema(assignSchema, body), getRequestContext(request))) };
  }

  @Post("cases/:caseId/proposals")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async propose(@Param() params: unknown, @Body() body: unknown, @Req() request: FastifyRequest) {
    const { caseId } = parseSchema(caseParams, params);
    const context = getRequestContext(request);
    return { data: settlementJson(await this.cases.propose(caseId, parseSchema(idempotencyKeySchema, context.idempotencyKey),
      parseSchema(proposalSchema, body), context)) };
  }

  @Post("cases/:caseId/proposals/:proposalId/approve")
  @Roles("OPS", "ADMIN")
  @HttpCode(200)
  async approve(@Param() params: unknown, @Req() request: FastifyRequest) {
    const { caseId, proposalId } = parseSchema(approvalParams, params);
    const context = getRequestContext(request);
    return { data: settlementJson(await this.cases.approve(caseId, proposalId, parseSchema(idempotencyKeySchema, context.idempotencyKey), context)) };
  }

  @Get("timeline")
  @Header("Cache-Control", "no-store")
  async timeline(@Query() query: unknown) {
    return { data: settlementJson(await this.timelineService.get(parseSchema(timelineQuerySchema, query))) };
  }

  @Get("dispatch-review")
  @Header("Cache-Control", "no-store")
  async dispatchReview() {
    return { data: settlementJson(await this.timelineService.dispatchReview()) };
  }
}
