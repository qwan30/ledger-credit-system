import { Module } from "@nestjs/common";

import { IdempotencyService } from "@/common/idempotency/idempotency.service";
import { AuditModule } from "@/modules/audit/audit.module";
import { LedgerModule } from "@/modules/ledger/ledger.module";
import { MerchantDispatchHandler } from "./merchant-dispatch.handler";
import { MerchantObservationsService } from "./merchant-observations.service";
import { MerchantPaymentsController, MerchantRailCallbackController } from "./merchant-payments.controller";
import { MerchantPaymentsService } from "./merchant-payments.service";

@Module({
  imports: [AuditModule, LedgerModule],
  controllers: [MerchantPaymentsController, MerchantRailCallbackController],
  providers: [IdempotencyService, MerchantPaymentsService, MerchantObservationsService, MerchantDispatchHandler],
  exports: [MerchantPaymentsService]
})
export class MerchantPaymentsModule {}
