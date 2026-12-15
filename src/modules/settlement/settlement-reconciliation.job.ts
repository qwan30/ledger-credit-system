import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";

import { AppConfigService } from "@/common/config/app-config.service";
import { PrismaService } from "@/common/prisma/prisma.service";
import { SettlementReconciliationService } from "./settlement-reconciliation.service";

@Injectable()
export class SettlementReconciliationJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SettlementReconciliationJob.name);
  private timer?: NodeJS.Timeout;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SettlementReconciliationService) private readonly reconciler: SettlementReconciliationService
  ) {}

  onApplicationBootstrap() {
    if (this.config.nodeEnv === "test" || this.config.paymentDispatchPaused) return;
    this.timer = setInterval(() => {
      this.running ??= this.tick().catch((error: unknown) => {
        this.logger.error({ event: "settlement_reconciliation_scan_failed", errorName: error instanceof Error ? error.name : "UnknownError" });
      }).finally(() => { this.running = undefined; });
    }, 5000).unref();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }

  private async tick() {
    const periods = await this.prisma.settlementPeriod.findMany({
      where: { nextReconcileAt: { lte: new Date() } },
      orderBy: [{ nextReconcileAt: "asc" }, { id: "asc" }],
      take: 16, select: { id: true }
    });
    for (const period of periods) {
      try {
        await this.reconciler.reconcile(period.id, "INCREMENTAL");
      } catch (error) {
        this.logger.error({ event: "settlement_reconciliation_failed", periodId: period.id,
          errorName: error instanceof Error ? error.name : "UnknownError" });
      }
    }
  }
}
