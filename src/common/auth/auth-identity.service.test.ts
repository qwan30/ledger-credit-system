import { describe, expect, it, vi } from "vitest";

import { AuthIdentityService } from "@/common/auth/auth-identity.service";
import { PasswordHasher } from "@/common/auth/password-hasher";
import { createOpaqueToken, hashOpaqueToken } from "@/common/auth/token-hasher";
import { AppException } from "@/common/errors/app-exception";

describe("AuthIdentityService & crypto helpers", () => {
  const config = {
    authCustomerAudience: "customer-api",
    authOperatorAudience: "ops-api",
    authInternalIssuer: "ledger-credit-system",
    authAccessTtlSeconds: 900,
    authRefreshTtlSeconds: 604800,
    jwtSecret: "test-jwt-secret-123456"
  };

  it("hashes and verifies passwords and opaque tokens safely", () => {
    const hasher = new PasswordHasher();
    const hashed = hasher.hash("super-secret-password");

    expect(hasher.verify("super-secret-password", hashed)).toBe(true);
    expect(hasher.verify("wrong-password", hashed)).toBe(false);
    expect(hasher.verify("super-secret-password", "malformed")).toBe(false);

    const opaque = createOpaqueToken();
    expect(opaque.length).toBeGreaterThan(16);
    expect(hashOpaqueToken(opaque)).toHaveLength(64);
  });

  it("authenticates password login for active customer principals and rejects wrong audience", async () => {
    const hasher = new PasswordHasher();
    const secretHash = hasher.hash("correct-password");
    const tx = {
      authSession: { create: vi.fn().mockResolvedValue({ id: "session-1" }) },
      refreshToken: { create: vi.fn().mockResolvedValue({ id: "rt-1" }) }
    };
    const prisma = {
      authPrincipal: {
        findUnique: vi.fn().mockResolvedValue({
          id: "principal-1",
          actorId: "cust-1",
          actorType: "CUSTOMER",
          status: "ACTIVE",
          credentials: [{ type: "PASSWORD", secretHash }],
          roleBindings: [{ role: "CUSTOMER" }]
        })
      },
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx))
    };
    const signAsync = vi.fn().mockResolvedValue("signed-jwt");
    const record = vi.fn().mockResolvedValue(undefined);

    const service = new AuthIdentityService(
      prisma as never,
      { signAsync } as never,
      config as never,
      hasher,
      {} as never,
      { record } as never
    );

    const result = await service.login(
      {
        grantType: "password",
        audience: "customer-api",
        loginId: "shop@example.vn",
        secret: "correct-password"
      },
      { correlationId: "corr-auth-1" }
    );

    expect(result.data.accessToken).toBe("signed-jwt");
    expect(record).toHaveBeenCalled();

    await expect(
      service.login(
        {
          grantType: "password",
          audience: "ops-api",
          loginId: "shop@example.vn",
          secret: "correct-password"
        },
        { correlationId: "corr-auth-2" }
      )
    ).rejects.toBeInstanceOf(AppException);
  });

  it("exchanges OIDC subject token for operator session", async () => {
    const tx = {
      authSession: { create: vi.fn().mockResolvedValue({ id: "session-ops" }) },
      refreshToken: { create: vi.fn().mockResolvedValue({ id: "rt-ops" }) }
    };
    const prisma = {
      externalIdentity: {
        findUnique: vi.fn().mockResolvedValue({
          principal: {
            id: "principal-ops",
            actorId: "ops-1",
            actorType: "OPS",
            status: "ACTIVE",
            roleBindings: [{ role: "OPS" }]
          }
        })
      },
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx))
    };

    const service = new AuthIdentityService(
      prisma as never,
      { signAsync: vi.fn().mockResolvedValue("ops-jwt") } as never,
      config as never,
      new PasswordHasher(),
      {
        verifySubjectToken: vi.fn().mockResolvedValue({
          issuer: "https://idp.example.com",
          subject: "sub-1"
        })
      } as never,
      { record: vi.fn().mockResolvedValue(undefined) } as never
    );

    const result = await service.login(
      {
        grantType: "token-exchange",
        audience: "ops-api",
        subjectToken: "oidc-token"
      },
      { correlationId: "corr-oidc" }
    );

    expect(result.data.principal.actorType).toBe("OPS");
  });

  it("rotates active refresh tokens, revokes replayed sessions, and handles logout", async () => {
    const updateManySession = vi.fn().mockResolvedValue({ count: 1 });
    const updateManyRefresh = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      authPrincipal: {
        findUnique: vi.fn().mockResolvedValue({
          id: "principal-1",
          actorId: "cust-1",
          actorType: "CUSTOMER",
          status: "ACTIVE",
          roleBindings: [{ role: "CUSTOMER" }]
        })
      },
      refreshToken: {
        create: vi.fn().mockResolvedValue({ id: "rt-new" }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: updateManyRefresh
      },
      authSession: {
        update: vi.fn().mockResolvedValue({}),
        updateMany: updateManySession
      }
    };

    const findRefresh = vi
      .fn()
      .mockResolvedValueOnce({
        id: "rt-old",
        sessionId: "sess-1",
        revokedAt: null,
        replacedByTokenId: null,
        expiresAt: new Date(Date.now() + 60_000),
        session: {
          id: "sess-1",
          principalId: "principal-1",
          audience: "customer-api",
          status: "ACTIVE",
          revokedAt: null,
          refreshExpiresAt: new Date(Date.now() + 60_000),
          principal: { status: "ACTIVE", roleBindings: [{ role: "CUSTOMER" }] }
        }
      })
      .mockResolvedValueOnce({
        id: "rt-replayed",
        sessionId: "sess-1",
        revokedAt: new Date(),
        replacedByTokenId: "rt-new",
        expiresAt: new Date(Date.now() + 60_000),
        session: { id: "sess-1" }
      })
      .mockResolvedValueOnce({
        id: "rt-logout",
        sessionId: "sess-1",
        session: { id: "sess-1" }
      });

    const service = new AuthIdentityService(
      {
        refreshToken: { findUnique: findRefresh },
        $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx))
      } as never,
      { signAsync: vi.fn().mockResolvedValue("rotated-jwt") } as never,
      config as never,
      new PasswordHasher(),
      {} as never,
      { record: vi.fn().mockResolvedValue(undefined) } as never
    );

    const rotated = await service.refresh({ refreshToken: "raw-1" }, { correlationId: "c-1" });
    expect(rotated.data.accessToken).toBe("rotated-jwt");

    await expect(service.refresh({ refreshToken: "raw-replayed" }, { correlationId: "c-2" })).rejects.toMatchObject({
      code: "refresh_token_replayed"
    });
    expect(updateManySession).toHaveBeenCalled();

    await expect(service.logout({ refreshToken: "raw-logout" }, { correlationId: "c-3" })).resolves.toEqual({
      loggedOut: true
    });
  });

  it("verifies access tokens against active session and role bindings", async () => {
    const service = new AuthIdentityService(
      {
        authSession: {
          findUnique: vi.fn().mockResolvedValue({
            id: "sess-1",
            principalId: "principal-1",
            audience: "customer-api",
            status: "ACTIVE",
            revokedAt: null,
            principal: {
              id: "principal-1",
              actorId: "cust-1",
              actorType: "CUSTOMER",
              status: "ACTIVE",
              roleBindings: [{ role: "CUSTOMER" }]
            }
          })
        }
      } as never,
      {
        verifyAsync: vi.fn().mockResolvedValue({
          sub: "cust-1",
          pid: "principal-1",
          actorType: "CUSTOMER",
          roles: ["CUSTOMER"],
          aud: "customer-api",
          iss: "ledger-credit-system",
          sid: "sess-1",
          jti: "jti-1"
        })
      } as never,
      config as never,
      new PasswordHasher(),
      {} as never,
      {} as never
    );

    await expect(service.authenticateAccessToken("valid-jwt")).resolves.toEqual({
      actor: {
        actorId: "cust-1",
        actorType: "CUSTOMER",
        roles: ["CUSTOMER"]
      },
      audience: "customer-api"
    });
  });
});
