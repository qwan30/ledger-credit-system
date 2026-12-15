import { Controller, Get, Header, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";

import { Public } from "@/common/auth/public.decorator";
import { Roles } from "@/common/auth/roles.decorator";
import { parseSchema } from "@/common/http/parse-schema";
import { getRequestContext } from "@/common/http/request-context";
import { MerchantObservationsService } from "./merchant-observations.service";
import { merchantOrderIdSchema, merchantOrderSchema, merchantPayoutSchema, merchantRefundSchema } from "./merchant-payments.schemas";
import { MerchantPaymentsService } from "./merchant-payments.service";

type OrderRequest = FastifyRequest<{ Params: { orderId: string } }>;

@Controller("merchant-payments")
@Roles("CUSTOMER")
export class MerchantPaymentsController {
  constructor(@Inject(MerchantPaymentsService) private readonly payments: MerchantPaymentsService) {}

  @Post()
  @Header("Cache-Control", "no-store")
  async create(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const result = await this.payments.createOrder(parseSchema(merchantOrderSchema, request.body), getRequestContext(request));
    reply.status(result.statusCode);
    return result.body;
  }

  @Get(":orderId")
  @Header("Cache-Control", "no-store")
  async get(@Req() request: OrderRequest) {
    const id = parseSchema(merchantOrderIdSchema, request.params.orderId);
    return { data: await this.payments.getOrder(id, getRequestContext(request)) };
  }

  @Post(":orderId/refunds")
  @Header("Cache-Control", "no-store")
  async refund(@Req() request: OrderRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const id = parseSchema(merchantOrderIdSchema, request.params.orderId);
    const result = await this.payments.refund(id, parseSchema(merchantRefundSchema, request.body), getRequestContext(request));
    reply.status(result.statusCode);
    return result.body;
  }

  @Post(":orderId/payouts")
  @Header("Cache-Control", "no-store")
  async payout(@Req() request: OrderRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const id = parseSchema(merchantOrderIdSchema, request.params.orderId);
    parseSchema(merchantPayoutSchema, request.body ?? {});
    const result = await this.payments.payout(id, getRequestContext(request));
    reply.status(result.statusCode);
    return result.body;
  }
}

@Controller("integrations/merchant-payments/synthetic")
export class MerchantRailCallbackController {
  constructor(@Inject(MerchantObservationsService) private readonly observations: MerchantObservationsService) {}

  @Public()
  @HttpCode(202)
  @Header("Cache-Control", "no-store")
  @Post("events")
  async receive(@Req() request: FastifyRequest) {
    return { data: await this.observations.receiveCallback(request.body, request.headers["x-rail-signature"]) };
  }
}
