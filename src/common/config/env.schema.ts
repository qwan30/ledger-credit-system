import { z } from "zod";

const numericString = z
  .string()
  .trim()
  .min(1)
  .regex(/^\d+$/);

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: numericString.default("3000"),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(16),
  SUPPORTED_CURRENCIES: z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((currency) => currency.trim().toUpperCase())
        .filter(Boolean)
    )
    .refine((value) => value.length > 0, { message: "At least one currency must be configured." }),
  BUSINESS_TIMEZONE: z.string().min(1),
  CLOSE_WINDOW_CRON: z.string().min(1),
  BATCH_SHARD_SIZE: numericString.default("500"),
  BATCH_WORKER_CONCURRENCY: numericString.default("25"),
  SCORE_APPROVE_THRESHOLD: numericString.default("700"),
  SCORE_REJECT_THRESHOLD: numericString.default("550"),
  RATE_LIMIT_MAX: numericString.default("100"),
  RATE_LIMIT_WINDOW_MS: numericString.default("60000"),
  EXTERNAL_RAIL_DEFAULT_PROVIDER: z.string().trim().min(1).default("simulator"),
  EXTERNAL_RAIL_CALLBACK_SECRET: z.string().trim().min(8).default("callback-secret"),
  EXTERNAL_RAIL_RECONCILIATION_MIN_AGE_SECONDS: z.coerce.number().int().min(1).max(86_400).default(300),
  PAYMENT_DISPATCH_PAUSED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  PAYMENT_RAIL_SIMULATOR_URL: z.string().url().optional(),
  PAYMENT_RAIL_SIMULATOR_TOKEN: z.string().min(16).optional(),
  PAYMENT_RAIL_SIMULATOR_CONTRACT: z.enum(["synthetic-no-dedup-v1", "synthetic-dedup-24h-v1"])
    .default("synthetic-no-dedup-v1"),
  EXTERNAL_SIMULATOR_SETTLEMENT_DELAY_MS: numericString.default("250"),
  INTEREST_RATE_BPS: numericString.default("250"),
  AUTH_ACCESS_TTL_SECONDS: numericString.default("900"),
  AUTH_REFRESH_TTL_SECONDS: numericString.default("604800"),
  AUTH_INTERNAL_ISSUER: z.string().trim().min(1).default("ledger-credit-system"),
  AUTH_CUSTOMER_AUDIENCE: z.string().trim().min(1).default("customer-api"),
  AUTH_OPERATOR_AUDIENCE: z.string().trim().min(1).default("ops-api"),
  AUTH_OIDC_ISSUER: z.string().trim().url().optional(),
  AUTH_OIDC_JWKS_URI: z.string().trim().url().optional(),
  AUTH_OIDC_AUDIENCE: z.string().trim().min(1).optional(),
  CORS_ALLOWED_ORIGINS: z.string().trim().optional()
}).refine(
  (config) => config.NODE_ENV !== "production" || config.EXTERNAL_RAIL_CALLBACK_SECRET.length >= 32,
  {
    path: ["EXTERNAL_RAIL_CALLBACK_SECRET"],
    message: "Configure an external rail callback secret of at least 32 characters in production."
  }
).refine(
  (config) => Boolean(config.PAYMENT_RAIL_SIMULATOR_URL) === Boolean(config.PAYMENT_RAIL_SIMULATOR_TOKEN) &&
    (config.EXTERNAL_RAIL_DEFAULT_PROVIDER !== "synthetic" || Boolean(config.PAYMENT_RAIL_SIMULATOR_URL)),
  { path: ["PAYMENT_RAIL_SIMULATOR_URL"], message: "The synthetic rail requires both a loopback URL and a token." }
);

export type AppEnvironment = z.infer<typeof envSchema>;

export function validateEnvironment(config: Record<string, unknown>): AppEnvironment {
  return envSchema.parse(config);
}
