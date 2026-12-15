import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";

import { AuthModule } from "@/common/auth/auth.module";
import { AppConfigModule } from "@/common/config/app-config.module";
import { validateEnvironment } from "@/common/config/env.schema";
import { JobsModule } from "@/common/jobs/jobs.module";
import { PrismaModule } from "@/common/prisma/prisma.module";
import { AccountsModule } from "@/modules/accounts/accounts.module";
import { AuditModule } from "@/modules/audit/audit.module";
import { BatchModule } from "@/modules/batch/batch.module";
import { CreditModule } from "@/modules/credit/credit.module";
import { HealthModule } from "@/modules/health/health.module";
import { LedgerModule } from "@/modules/ledger/ledger.module";
import { MerchantsModule } from "@/modules/merchants/merchants.module";
import { OpsModule } from "@/modules/ops/ops.module";
import { TransfersModule } from "@/modules/transfers/transfers.module";

function validateAppConfig(rawConfig: Record<string, unknown>) {
  if (rawConfig.NODE_ENV === "production") {
    return validateEnvironment(rawConfig);
  }

  return validateEnvironment({
    ...rawConfig,
    DATABASE_URL:
      rawConfig.DATABASE_URL ??
      "postgresql://postgres:postgres@127.0.0.1:55432/ledger_credit_system?schema=public",
    JWT_SECRET: rawConfig.JWT_SECRET ?? "dev-only-jwt-secret-change-in-prod-32b",
    SUPPORTED_CURRENCIES: rawConfig.SUPPORTED_CURRENCIES ?? "VND,USD",
    BUSINESS_TIMEZONE: rawConfig.BUSINESS_TIMEZONE ?? "Asia/Ho_Chi_Minh",
    CLOSE_WINDOW_CRON: rawConfig.CLOSE_WINDOW_CRON ?? "0 0 * * *"
  });
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateAppConfig
    }),
    AppConfigModule,
    LoggerModule.forRoot({
      pinoHttp: {
        redact: {
          paths: [
            "req.headers.authorization",
            "req.headers.cookie",
            "req.headers['x-external-rail-secret']",
            "res.headers['set-cookie']"
          ],
          censor: "[REDACTED]"
        }
      }
    }),
    PrismaModule,
    JobsModule,
    AuthModule,
    AuditModule,
    LedgerModule,
    HealthModule,
    AccountsModule,
    TransfersModule,
    CreditModule,
    BatchModule,
    OpsModule,
    MerchantsModule
  ]
})
export class AppModule {}
