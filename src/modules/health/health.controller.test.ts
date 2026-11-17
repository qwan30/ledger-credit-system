import { describe, expect, it, vi } from "vitest";

import type { AppException } from "@/common/errors/app-exception";
import { HealthController } from "@/modules/health/health.controller";

describe("HealthController", () => {
  it("checks PostgreSQL connectivity on /health/ready", async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ "?column?": 1 }]);
    const controller = new HealthController({ $queryRaw: queryRaw } as never);

    await expect(controller.ready()).resolves.toEqual({
      data: {
        status: "ready"
      }
    });
    expect(queryRaw).toHaveBeenCalled();
  });

  it("throws 503 database_unavailable when PostgreSQL check fails", async () => {
    const queryRaw = vi.fn().mockRejectedValue(new Error("connection refused"));
    const controller = new HealthController({ $queryRaw: queryRaw } as never);

    await expect(controller.ready()).rejects.toMatchObject({
      statusCode: 503,
      code: "database_unavailable"
    } satisfies Partial<AppException>);
  });
});
