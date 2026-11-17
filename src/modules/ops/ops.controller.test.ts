import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";

import { ROLES_KEY } from "@/common/auth/roles.decorator";
import { AppException } from "@/common/errors/app-exception";
import { OpsController } from "@/modules/ops/ops.controller";

describe("OpsController", () => {
  it("restricts retryBatch to OPS and ADMIN roles (excluding AUDITOR)", () => {
    const descriptor = Object.getOwnPropertyDescriptor(OpsController.prototype, "retryBatch");
    const handlerRoles = Reflect.getMetadata(ROLES_KEY, descriptor?.value as object) as string[] | undefined;

    expect(handlerRoles).toEqual(["OPS", "ADMIN"]);
    expect(handlerRoles).not.toContain("AUDITOR");
  });

  it("rejects non-numeric or negative limit on getAuditEvents", async () => {
    const controller = new OpsController(
      {} as never,
      {} as never,
      {} as never,
      { search: vi.fn() } as never,
      {} as never
    );

    await expect(controller.getAuditEvents(undefined, undefined, undefined, undefined, "abc")).rejects.toBeInstanceOf(
      AppException
    );
    await expect(controller.getAuditEvents(undefined, undefined, undefined, undefined, "-5")).rejects.toBeInstanceOf(
      AppException
    );
  });
});
