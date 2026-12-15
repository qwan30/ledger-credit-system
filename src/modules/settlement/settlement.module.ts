import { Module } from "@nestjs/common";

import { AuditModule } from "@/modules/audit/audit.module";
import { MerchantPaymentsModule } from "@/modules/merchant-payments/merchant-payments.module";
import { SettlementCasesService } from "./settlement-cases.service";
import { SettlementController } from "./settlement.controller";
import { SettlementPeriodService } from "./settlement-period.service";
import { SettlementReconciliationJob } from "./settlement-reconciliation.job";
import { SettlementReconciliationService } from "./settlement-reconciliation.service";
import { SettlementTimelineService } from "./settlement-timeline.service";

@Module({
  imports: [AuditModule, MerchantPaymentsModule],
  controllers: [SettlementController],
  providers: [SettlementPeriodService, SettlementCasesService, SettlementReconciliationService,
    SettlementReconciliationJob, SettlementTimelineService],
  exports: [SettlementReconciliationService]
})
export class SettlementModule {}
