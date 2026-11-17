import { Controller, Get, Inject } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { Public } from "@/common/auth/public.decorator";
import { AppException } from "@/common/errors/app-exception";
import { PrismaService } from "@/common/prisma/prisma.service";

@Controller("health")
export class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Public()
  @Get("live")
  live() {
    return {
      data: {
        status: "ok"
      }
    };
  }

  @Public()
  @Get("ready")
  async ready() {
    try {
      await this.prisma.$queryRaw(Prisma.sql`SELECT 1`);
    } catch {
      throw new AppException(503, "database_unavailable", "Database readiness check failed.");
    }

    return {
      data: {
        status: "ready"
      }
    };
  }
}
