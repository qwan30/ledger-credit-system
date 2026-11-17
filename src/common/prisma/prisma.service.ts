import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import type { AppEnvironment } from "@/common/config/env.schema";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly nodeEnv: AppEnvironment["NODE_ENV"];
  private connected = false;

  constructor(@Inject(AppConfigService) config: AppConfigService) {
    super({
      datasourceUrl: config.databaseUrl
    });
    this.nodeEnv = config.nodeEnv;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.connected = true;
    } catch (error) {
      if (this.nodeEnv === "production") {
        throw error;
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.connected) {
      await this.$disconnect();
      this.connected = false;
    }
  }
}
