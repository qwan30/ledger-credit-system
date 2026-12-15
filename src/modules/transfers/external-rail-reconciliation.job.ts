import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";

import { AppConfigService } from "@/common/config/app-config.service";
import { JobsService } from "@/common/jobs/jobs.service";
import { PrismaService } from "@/common/prisma/prisma.service";
import { ExternalRailService } from "@/modules/transfers/external-rail.service";

const queueName = "external-transfer.reconcile-pending";
const batchLimit = 50;

@Injectable()
export class ExternalRailReconciliationJob implements OnModuleInit {
  private readonly logger = new Logger(ExternalRailReconciliationJob.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JobsService) private readonly jobs: JobsService,
    @Inject(ExternalRailService) private readonly externalRail: ExternalRailService,
    @Inject(AppConfigService) private readonly config: AppConfigService
  ) {}

  async onModuleInit(): Promise<void> {
    await this.jobs.registerHandler(queueName, () => this.reconcilePending());
    await this.jobs.schedule(queueName, "* * * * *");
  }

  private async reconcilePending(): Promise<void> {
    const cutoff = new Date(Date.now() - this.config.externalRailReconciliationMinAgeSeconds * 1_000);
    const claimed = await this.prisma.$queryRaw<Array<{ id: string }>>`
      WITH eligible AS (
        SELECT id FROM transfer_request
        WHERE "transferType" = 'INTERBANK' AND status = 'PENDING_EXTERNAL'
          AND "createdAt" <= (${cutoff}::timestamptz AT TIME ZONE 'UTC')
          AND ("lastExternalReconciliationAttemptAt" IS NULL
            OR "lastExternalReconciliationAttemptAt" <= (${cutoff}::timestamptz AT TIME ZONE 'UTC'))
          AND EXISTS (
            SELECT 1 FROM external_transfer_event AS event
            WHERE event."transferRequestId" = transfer_request.id AND event."eventType" = 'ACKNOWLEDGED'
              AND event.provider = COALESCE(transfer_request."externalRailProvider", ${this.config.externalRailDefaultProvider})
          )
        ORDER BY COALESCE("lastExternalReconciliationAttemptAt", "createdAt"), id
        LIMIT ${batchLimit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE transfer_request AS transfer
      SET "lastExternalReconciliationAttemptAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      FROM eligible
      WHERE transfer.id = eligible.id
      RETURNING transfer.id
    `;

    for (const { id } of claimed) {
      try {
        await this.externalRail.reconcileTransfer(id, {
          correlationId: crypto.randomUUID(),
          actor: { actorId: "external-rail-reconciliation", actorType: "SYSTEM", roles: [] }
        });
      } catch (error) {
        this.logger.warn({
          transferRequestId: id,
          errorType: error instanceof Error ? error.name : typeof error,
          message: "External reconciliation will retry on a later scan."
        });
      }
    }
  }
}
