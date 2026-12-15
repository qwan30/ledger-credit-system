import { describe, expect, it } from "vitest";

import { validateEnvironment } from "@/common/config/env.schema";

describe("validateEnvironment", () => {
  it("parses and transforms a valid environment", () => {
    expect(
      validateEnvironment({
        PORT: "3000",
        DATABASE_URL: "https://example.com/db",
        JWT_SECRET: "very-secret-token",
        SUPPORTED_CURRENCIES: "usd, eur",
        BUSINESS_TIMEZONE: "UTC",
        CLOSE_WINDOW_CRON: "0 0 * * *",
        BATCH_SHARD_SIZE: "500",
        SCORE_APPROVE_THRESHOLD: "700",
        SCORE_REJECT_THRESHOLD: "550",
        RATE_LIMIT_MAX: "100",
        RATE_LIMIT_WINDOW_MS: "60000",
        EXTERNAL_RAIL_DEFAULT_PROVIDER: "simulator",
        EXTERNAL_RAIL_CALLBACK_SECRET: "callback-secret",
        EXTERNAL_SIMULATOR_SETTLEMENT_DELAY_MS: "100",
        INTEREST_RATE_BPS: "250"
      })
    ).toMatchObject({
      NODE_ENV: "development",
      SUPPORTED_CURRENCIES: ["USD", "EUR"]
    });
  });

  it("rejects invalid environments", () => {
    expect(() =>
      validateEnvironment({
        DATABASE_URL: "not-a-url"
      })
    ).toThrow();
  });

  it("requires an explicit production callback secret with at least 32 characters", () => {
    const production = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://localhost/ledger",
      JWT_SECRET: "example-jwt-secret",
      SUPPORTED_CURRENCIES: "USD",
      BUSINESS_TIMEZONE: "UTC",
      CLOSE_WINDOW_CRON: "0 0 * * *"
    };
    expect(() => validateEnvironment(production)).toThrow(/EXTERNAL_RAIL_CALLBACK_SECRET/);
    expect(() => validateEnvironment({ ...production, EXTERNAL_RAIL_CALLBACK_SECRET: "callback-secret" }))
      .toThrow(/EXTERNAL_RAIL_CALLBACK_SECRET/);
    const localFixtureSecret = "fixture-only-production-format-secret";
    expect(validateEnvironment({ ...production, EXTERNAL_RAIL_CALLBACK_SECRET: localFixtureSecret }))
      .toMatchObject({ EXTERNAL_RAIL_CALLBACK_SECRET: localFixtureSecret });
  });
});
