import { Controller, Get, Header, Inject, Param } from "@nestjs/common";
import { z } from "zod";

import { Roles } from "@/common/auth/roles.decorator";
import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import { parseSchema } from "@/common/http/parse-schema";
import { PrismaService } from "@/common/prisma/prisma.service";
import { readReconciliationEvidence } from "@/modules/transfers/reconciliation-evidence";

const transferParamsSchema = z.object({ transferRequestId: z.string().uuid() });

@Controller("ops")
@Roles("OPS", "AUDITOR", "ADMIN")
export class OpsReconciliationController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppConfigService) private readonly config: AppConfigService
  ) {}

  @Get("transfers/:transferRequestId/reconciliation-evidence")
  @Header("Cache-Control", "no-store")
  async getReconciliationEvidence(@Param() params: unknown) {
    const { transferRequestId } = parseSchema(transferParamsSchema, params);
    const data = await readReconciliationEvidence(this.prisma, transferRequestId, this.config.externalRailDefaultProvider);
    if (!data) throw new AppException(404, "transfer_not_found", "Interbank transfer not found");
    return { data };
  }
}
