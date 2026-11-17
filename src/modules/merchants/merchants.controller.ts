import { Controller, Get, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";

import { Public } from "@/common/auth/public.decorator";
import { parseSchema } from "@/common/http/parse-schema";
import {
  createLoanOfferSchema,
  loanOfferParamsSchema,
  simulateBankTxSchema,
  simulateVietQrSchema,
  swipeTriageBodySchema,
  swipeTriageParamsSchema,
  updateMerchantSectorSchema
} from "@/modules/merchants/merchants.schemas";
import { MerchantsService } from "@/modules/merchants/merchants.service";

@Public()
@Controller("merchants")
export class MerchantsController {
  constructor(@Inject(MerchantsService) private readonly merchantsService: MerchantsService) {}

  @Get("demo-state")
  getDemoState() {
    return {
      data: this.merchantsService.getDemoState()
    };
  }

  @HttpCode(200)
  @Post("simulate/vietqr")
  simulateVietQr(@Req() request: FastifyRequest) {
    const input = parseSchema(simulateVietQrSchema, request.body);
    return this.merchantsService.simulateVietQr(input);
  }

  @HttpCode(200)
  @Post("simulate/bank-tx")
  simulateBankTx(@Req() request: FastifyRequest) {
    const input = parseSchema(simulateBankTxSchema, request.body);
    return this.merchantsService.simulateBankTx(input);
  }

  @HttpCode(200)
  @Post("swipe-triage/:itemId")
  swipeTriage(@Req() request: FastifyRequest) {
    const params = parseSchema(swipeTriageParamsSchema, request.params);
    const input = parseSchema(swipeTriageBodySchema, request.body);
    return this.merchantsService.swipeTriage(params.itemId, input);
  }

  @HttpCode(200)
  @Post("close-day")
  closeDay() {
    return this.merchantsService.closeDay();
  }

  @HttpCode(200)
  @Post("sector")
  updateSector(@Req() request: FastifyRequest) {
    const input = parseSchema(updateMerchantSectorSchema, request.body);
    return this.merchantsService.updateSector(input);
  }

  @HttpCode(201)
  @Post("loan-offers")
  createLoanOffer(@Req() request: FastifyRequest) {
    const input = parseSchema(createLoanOfferSchema, request.body);
    return this.merchantsService.createLoanOffer(input);
  }

  @HttpCode(200)
  @Post("loan-offers/:offerId/accept")
  acceptLoanOffer(@Req() request: FastifyRequest) {
    const params = parseSchema(loanOfferParamsSchema, request.params);
    return this.merchantsService.acceptLoanOffer(params.offerId);
  }

  @HttpCode(200)
  @Post("reset-demo")
  resetDemo() {
    return this.merchantsService.resetDemo();
  }
}
