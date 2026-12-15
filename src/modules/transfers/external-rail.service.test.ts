import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { AppException } from "@/common/errors/app-exception";
import { ExternalRailService } from "@/modules/transfers/external-rail.service";
import { SYNTHETIC_RAIL_PROVIDER, syntheticRailResultSchema } from "@/modules/payment-dispatch/synthetic-rail.protocol";

const signingKey = "fixture-signing-key-used-only-for-tests";
const service = new ExternalRailService(
  {} as never, {} as never, {} as never, {} as never, {} as never,
  { externalRailCallbackSecret: signingKey } as never, {} as never
);

describe("external rail callback authentication", () => {
  it("retains callback secret authentication for the local compatibility adapters", () => {
    expect(() => service.assertCallbackSecret(undefined)).toThrow(AppException);
    expect(() => service.assertCallbackSecret("short")).toThrow(AppException);
    expect(() => service.assertCallbackSecret(signingKey.slice(0, -1) + "X")).toThrow(AppException);
    expect(() => service.assertCallbackSecret(signingKey)).not.toThrow();
  });

  it("authenticates status, reference and exact amounts together for the synthetic rail", () => {
    const event = syntheticRailResultSchema.parse({
      status: "SETTLED", reference: "transfer-ref", eventId: "provider-event",
      amountMinor: "9007199254740999", currency: "USD", feeMinor: "0", effectiveAt: "2026-12-11T00:00:00.000Z"
    });
    const signature = createHmac("sha256", signingKey).update(JSON.stringify(event)).digest("hex");
    const headers = { secret: signingKey, signature };
    expect(() => service.authenticateCallback(SYNTHETIC_RAIL_PROVIDER, headers, event)).not.toThrow();
    expect(() => service.authenticateCallback(SYNTHETIC_RAIL_PROVIDER, headers, { ...event, amountMinor: "1" }))
      .toThrow("External rail callback signature is invalid.");
    expect(() => service.authenticateCallback(SYNTHETIC_RAIL_PROVIDER, { secret: signingKey, signature: undefined }, event))
      .toThrow("External rail callback signature is invalid.");
  });
});
