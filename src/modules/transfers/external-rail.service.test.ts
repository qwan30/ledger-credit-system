import { describe, expect, it, vi } from "vitest";

import { AppException } from "@/common/errors/app-exception";
import { ExternalRailRegistry } from "@/modules/transfers/external-rail.registry";
import { ExternalRailService } from "@/modules/transfers/external-rail.service";

describe("ExternalRailService", () => {
  it("does not apply the same provider event twice", async () => {
    const adapter = {
      provider: "simulator",
      submitTransfer: vi.fn(),
      normalizeInboundEvent: vi.fn().mockResolvedValue({
        provider: "simulator",
        providerEventId: "provider-event-1",
        externalReference: "ext-1",
        eventType: "SETTLED",
        payload: {
          status: "SETTLED"
        }
      }),
      reconcileTransfer: vi.fn()
    };

    const externalTransferEventCreateMany = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const transferUpdate = vi.fn().mockResolvedValue(undefined);

    const service = new ExternalRailService(
      {
        $transaction: vi.fn((callback) =>
          callback({
            $queryRaw: vi.fn().mockResolvedValue([{ id: "transfer-1" }]),
            externalTransferEvent: {
              findUniqueOrThrow: vi.fn().mockResolvedValue({ transferRequestId: "transfer-1" }),
              createMany: externalTransferEventCreateMany
            },
            transferRequest: {
              findUniqueOrThrow: vi.fn().mockResolvedValue({
                id: "transfer-1",
                status: "PENDING_EXTERNAL",
                externalReference: "ext-1",
                externalRailProvider: "simulator",
                correlationId: "corr-1",
                idempotencyKey: "idem-1",
                currency: "USD",
                amountMinor: 5000n,
                sourceAccountId: "account-1",
                destinationAccountId: null,
                destinationExternalBankCode: "BANK01",
                destinationExternalAccountNumber: "12345678",
                destinationExternalAccountName: "Receiver",
                failureReason: null,
                createdAt: new Date("2026-03-16T00:00:00.000Z"),
                sourceAccount: {
                  ledgerAccount: {
                    id: "ledger-source"
                  }
                }
              }),
              update: transferUpdate
            }
          })
        )
      } as never,
      {
        findSystemLedgerAccount: vi.fn().mockResolvedValue({ id: "ledger-clearing" }),
        postJournalEntry: vi.fn().mockResolvedValue(undefined)
      } as never,
      {
        recordInTransaction: vi.fn().mockResolvedValue(undefined)
      } as never,
      {
        registerHandler: vi.fn().mockResolvedValue(undefined),
        publish: vi.fn().mockResolvedValue(undefined)
      } as never,
      {
        get: vi.fn().mockReturnValue(adapter)
      } as never,
      {
        externalRailCallbackSecret: "callback-secret"
      } as never
    );

    const firstResponse = await service.ingestProviderEvent("simulator", {
      externalReference: "ext-1",
      status: "SETTLED"
    });
    await service.ingestProviderEvent("simulator", { externalReference: "ext-1", status: "SETTLED" });

    expect(adapter.normalizeInboundEvent).toHaveBeenCalledTimes(2);
    expect(transferUpdate).toHaveBeenCalledTimes(1);
    expect(firstResponse.destination).toMatchObject({
      type: "EXTERNAL_BANK",
      provider: "simulator",
      bankCode: "BANK01"
    });
  });

  it("requires the configured callback secret using length-safe constant-time comparison", () => {
    const service = new ExternalRailService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {
        externalRailCallbackSecret: "callback-secret"
      } as never
    );

    expect(() => service.assertCallbackSecret(undefined)).toThrow(AppException);
    expect(() => service.assertCallbackSecret("short")).toThrow(AppException);
    expect(() => service.assertCallbackSecret("callback-secreX")).toThrow(AppException);
    expect(() => service.assertCallbackSecret("callback-secret")).not.toThrow();
  });

  it("compensates failed external transfers and supports registry, reconcile, and redrive", async () => {
    const simAdapter = {
      provider: "simulator",
      submitTransfer: vi.fn().mockResolvedValue([]),
      normalizeInboundEvent: vi.fn().mockResolvedValue({
        provider: "simulator",
        providerEventId: "fail-ev-1",
        externalReference: "ext-fail-1",
        eventType: "FAILED",
        failureReason: "Account closed",
        payload: { status: "FAILED" }
      }),
      reconcileTransfer: vi.fn().mockResolvedValue(null)
    };
    const registry = new ExternalRailRegistry(simAdapter as never, { provider: "mock-bank" } as never);
    expect(registry.get("simulator")).toBe(simAdapter);
    expect(() => registry.get("unknown")).toThrow(AppException);

    const postJournalEntry = vi.fn().mockResolvedValue(undefined);
    const publish = vi.fn().mockResolvedValue(undefined);
    const baseTransfer = {
      id: "transfer-fail-1",
      status: "PENDING_EXTERNAL",
      externalReference: "ext-fail-1",
      externalRailProvider: "simulator",
      correlationId: "corr-f-1",
      idempotencyKey: "idem-f-1",
      currency: "VND",
      amountMinor: 100_000n,
      sourceAccountId: "acc-1",
      destinationAccountId: null,
      destinationExternalBankCode: "VCB",
      destinationExternalAccountNumber: "00112233",
      destinationExternalAccountName: "Nguyen Van A",
      failureReason: null,
      createdAt: new Date("2026-06-17T00:00:00.000Z"),
      sourceAccount: { ledgerAccount: { id: "ledger-src" } }
    };

    const service = new ExternalRailService(
      {
        transferRequest: {
          findUnique: vi.fn().mockResolvedValue(baseTransfer)
        },
        externalTransferEvent: {
          findMany: vi.fn().mockResolvedValue([
            {
              provider: "simulator",
              providerEventId: "ev-1",
              eventType: "SUBMITTED",
              payload: {},
              processedAt: null,
              createdAt: new Date("2026-06-17T00:00:00.000Z")
            }
          ])
        },
        $transaction: vi.fn((cb: (tx: unknown) => unknown) =>
          cb({
            $queryRaw: vi.fn().mockResolvedValue([{ id: baseTransfer.id }]),
            externalTransferEvent: {
              createMany: vi.fn().mockResolvedValue({ count: 1 }),
              create: vi.fn().mockResolvedValue(undefined)
            },
            transferRequest: {
              findUniqueOrThrow: vi.fn().mockResolvedValue(baseTransfer),
              update: vi.fn().mockResolvedValue(undefined)
            }
          })
        )
      } as never,
      {
        findSystemLedgerAccount: vi.fn().mockResolvedValue({ id: "ledger-clearing" }),
        postJournalEntry
      } as never,
      { record: vi.fn().mockResolvedValue(undefined), recordInTransaction: vi.fn().mockResolvedValue(undefined) } as never,
      {
        registerHandler: vi.fn().mockResolvedValue(undefined),
        publish
      } as never,
      registry,
      {
        externalRailCallbackSecret: "callback-secret",
        externalRailDefaultProvider: "simulator"
      } as never
    );

    const compensated = await service.ingestProviderEvent("simulator", {});
    expect(compensated.status).toBe("COMPENSATED");
    expect(postJournalEntry).toHaveBeenCalled();

    const reconciled = await service.reconcileTransfer("transfer-fail-1", { correlationId: "c-rec" });
    expect(reconciled.transferRequestId).toBe("transfer-fail-1");

    const redriven = await service.redriveTransfer("transfer-fail-1", { correlationId: "c-red" });
    expect(redriven.accepted).toBe(true);
    expect(publish).toHaveBeenCalled();

    const events = await service.getExternalEvents("transfer-fail-1");
    expect(events).toHaveLength(1);
  });
});
