/* eslint-disable @typescript-eslint/no-require-imports */
import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import PgBoss = require("pg-boss");

import { AppConfigService } from "@/common/config/app-config.service";
import type { AppEnvironment } from "@/common/config/env.schema";

type JobHandler<T> = (data: T) => Promise<void>;

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private boss: PgBoss | undefined;
  private readonly ensuredQueues = new Set<string>();
  private queueCreation: Promise<void> = Promise.resolve();
  private readonly handlers = new Map<string, JobHandler<unknown>>();
  private inlineMode: boolean;
  private readonly nodeEnv: AppEnvironment["NODE_ENV"];
  private startPromise: Promise<void> | undefined;

  constructor(@Inject(AppConfigService) config: AppConfigService) {
    this.nodeEnv = config.nodeEnv;
    this.inlineMode = config.nodeEnv === "test";

    if (!this.inlineMode) {
      this.boss = new PgBoss({
        connectionString: config.databaseUrl
      });
      this.boss.on("error", () => undefined);
    }
  }

  async onModuleInit(): Promise<void> {
    await this.ensureStarted();
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.inlineMode && this.boss) {
      try {
        await this.boss.stop();
      } catch {
        this.boss = undefined;
      }
    }
  }

  async publish<T extends object>(name: string, data: T): Promise<string | null> {
    await this.ensureStarted();

    if (this.inlineMode || !this.boss) {
      const handler = this.handlers.get(name);

      if (handler) {
        await handler(data);
      }

      return null;
    }

    await this.ensureQueue(name);
    return this.boss.send(name, data);
  }

  async registerHandler<T>(name: string, handler: JobHandler<T>): Promise<void> {
    this.handlers.set(name, handler as JobHandler<unknown>);
    await this.ensureStarted();

    if (this.inlineMode || !this.boss) {
      return;
    }

    await this.ensureQueue(name);
    await this.boss.work<T>(name, async (jobs) => {
      for (const job of jobs) {
        await handler(job.data);
      }
    });
  }

  async schedule(name: string, cron: string, data?: object): Promise<void> {
    await this.ensureStarted();

    if (this.inlineMode || !this.boss) {
      return;
    }

    await this.ensureQueue(name);
    await this.boss.schedule(name, cron, data);
  }

  private async ensureStarted(): Promise<void> {
    if (this.inlineMode || !this.boss) {
      return;
    }

    if (!this.startPromise) {
      this.startPromise = (async () => {
        try {
          await this.boss!.start();
        } catch (error) {
          if (this.nodeEnv === "production") {
            throw error;
          }

          this.inlineMode = true;
          this.boss = undefined;
        }
      })();
    }

    await this.startPromise;
  }

  private ensureQueue(name: string): Promise<void> {
    const creation = this.queueCreation.then(async () => {
      const boss = this.boss;
      if (this.ensuredQueues.has(name) || !boss) {
        return;
      }

      for (let attempt = 0; ; attempt += 1) {
        try {
          await boss.createQueue(name);
          break;
        } catch (error) {
          if (attempt >= 2 || !(error instanceof Error && "code" in error && error.code === "40P01")) {
            throw error;
          }
        }
      }

      this.ensuredQueues.add(name);
    });
    this.queueCreation = creation.catch(() => undefined);
    return creation;
  }
}
