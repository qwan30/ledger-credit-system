import { describe, expect, it } from "vitest";

import {
  authLoginSchema,
  authLogoutSchema,
  authRefreshSchema,
  mapExternalIdentitySchema,
  provisionPrincipalSchema,
  provisionRoleBindingSchema
} from "@/modules/auth/auth.schemas";

describe("auth schemas", () => {
  it("parses login, refresh, logout, role binding, and external identity payloads", () => {
    expect(
      authLoginSchema.parse({
        grantType: "password",
        audience: "customer-api",
        loginId: "user@example.com",
        secret: "password123"
      })
    ).toMatchObject({ grantType: "password" });

    expect(
      authLoginSchema.parse({
        grantType: "token-exchange",
        audience: "ops-api",
        subjectToken: "oidc-jwt"
      })
    ).toMatchObject({ grantType: "token-exchange" });

    expect(authRefreshSchema.parse({ refreshToken: "rt-1" })).toEqual({ refreshToken: "rt-1" });
    expect(authLogoutSchema.parse({ refreshToken: "rt-1" })).toEqual({ refreshToken: "rt-1" });
    expect(
      provisionRoleBindingSchema.parse({
        principalId: "11111111-1111-1111-1111-111111111111",
        role: "ops"
      })
    ).toEqual({
      principalId: "11111111-1111-1111-1111-111111111111",
      role: "OPS"
    });
    expect(
      mapExternalIdentitySchema.parse({
        principalId: "11111111-1111-1111-1111-111111111111",
        issuer: "https://idp.example.com",
        subject: "sub-1"
      })
    ).toMatchObject({ subject: "sub-1" });
  });

  it("enforces customerId consistency on principal provisioning", () => {
    const customerUuid = "11111111-1111-1111-1111-111111111111";

    expect(
      provisionPrincipalSchema.parse({
        actorType: "CUSTOMER",
        actorId: customerUuid,
        customerId: customerUuid,
        roles: ["customer"]
      })
    ).toMatchObject({ roles: ["CUSTOMER"] });

    expect(() =>
      provisionPrincipalSchema.parse({
        actorType: "CUSTOMER",
        actorId: customerUuid,
        roles: ["CUSTOMER"]
      })
    ).toThrow(/customerId is required/);

    expect(() =>
      provisionPrincipalSchema.parse({
        actorType: "OPS",
        actorId: "ops-1",
        customerId: customerUuid,
        roles: ["OPS"]
      })
    ).toThrow(/only be provided for customer/);
  });
});
