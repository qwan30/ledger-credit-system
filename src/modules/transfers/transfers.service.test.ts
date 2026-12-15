import { describe, expect, it, vi } from "vitest";

import { AppException } from "@/common/errors/app-exception";
import { TransfersService } from "@/modules/transfers/transfers.service";

describe("TransfersService", () => {
  const context = {
    correlationId: "corr-1",
    idempotencyKey: "idem-1",
    actor: {
      actorId: "customer-1",
      actorType: "CUSTOMER" as const,
      roles: ["CUSTOMER"]
    }
  };

  it("creates an internal transfer synchronously", async () => {
    const tx = {
      account: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: "account-source",
            customerId: "customer-1",
            status: "ACTIVE",
            currency: "USD",
            ledgerAccount: { id: "ledger-source" },
            balanceProjection: { currentMinor: 10_000n }
          })
          .mockResolvedValueOnce({
            id: "account-destination",
            currency: "USD",
            ledgerAccount: { id: "ledger-destination" }
          })
      },
      transferRequest: {
        create: vi.fn().mockResolvedValue({
          id: "transfer-1"
        }),
        update: vi
          .fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({
            id: "transfer-1",
            status: "SETTLED",
            correlationId: "corr-1"
          })
      }
    } as never;
    const ledgerPost = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const recordInTransaction = vi.fn().mockResolvedValue(undefined);
    const service = new TransfersService(
      {
        $transaction: vi.fn((callback) => callback(tx))
      } as never,
      {
        supportedCurrencies: ["USD"]
      } as never,
      {
        postJournalEntry: ledgerPost
      } as never,
      {
        recordInTransaction
      } as never,
      {
        lock: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue(null),
        begin: vi.fn().mockResolvedValue({ recordId: "idem-record-1" }),
        complete
      } as never,
      {
        get: vi.fn()
      } as never,
      {
        enqueue: vi.fn()
      } as never
    );

    const result = await service.createTransfer(
      {
        sourceAccountId: "account-source",
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: "account-destination"
        },
        amount: {
          currency: "USD",
          minorUnits: 5000
        }
      },
      context
    );

    expect(ledgerPost).toHaveBeenCalled();
    expect(complete).toHaveBeenCalled();
    expect(recordInTransaction).toHaveBeenCalled();
    expect(result).toEqual({
      statusCode: 200,
      body: {
        data: {
          transferRequestId: "transfer-1",
          status: "SETTLED",
          correlationId: "corr-1"
        }
      }
    });
  });

  it("records an external transfer with dispatch work in its transaction", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const transferUpdate = vi.fn().mockResolvedValue({});
    const create = vi.fn(({ data }: { data: { id: string; externalReference: string } }) => Promise.resolve(data));
    const tx = {
      account: {
        findUnique: vi.fn().mockResolvedValue({
          id: "account-source",
          customerId: "customer-1",
          status: "ACTIVE",
          currency: "USD",
          ledgerAccount: { id: "ledger-source" },
          balanceProjection: { currentMinor: 10_000n }
        })
      },
      transferRequest: {
        create,
        update: transferUpdate
      },
      externalTransferEvent: {
        create: vi.fn().mockResolvedValue(undefined)
      }
    } as never;
    const registryGet = vi.fn().mockReturnValue({
      provider: "mock-bank"
    });
    const service = new TransfersService(
      {
        $transaction: vi.fn((callback) => callback(tx))
      } as never,
      {
        supportedCurrencies: ["USD"]
      } as never,
      {
        postJournalEntry: vi.fn().mockResolvedValue(undefined),
        findSystemLedgerAccount: vi.fn().mockResolvedValue({ id: "ledger-clearing" })
      } as never,
      {
        recordInTransaction: vi.fn().mockResolvedValue(undefined)
      } as never,
      {
        lock: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue(null),
        begin: vi.fn().mockResolvedValue({ recordId: "idem-record-2" }),
        complete: vi.fn().mockResolvedValue(undefined)
      } as never,
      {
        get: registryGet
      } as never,
      {
        enqueue: publish
      } as never
    );

    const result = await service.createTransfer(
      {
        sourceAccountId: "account-source",
        destination: {
          type: "EXTERNAL_BANK",
          provider: "mock-bank",
          bankCode: "VCB",
          accountNumber: "12345678",
          accountName: "Receiver"
        },
        amount: {
          currency: "USD",
          minorUnits: 2500
        }
      },
      context
    );

    expect(registryGet).toHaveBeenCalledWith("mock-bank");
    expect(transferUpdate).not.toHaveBeenCalled();
    const intent = create.mock.calls[0]![0].data;
    expect(intent).toMatchObject({ id: expect.any(String), externalRailProvider: "mock-bank",
      status: "PENDING_EXTERNAL", externalReference: `mock_bank_${intent.id}` });
    expect(publish).toHaveBeenCalledWith(tx, expect.objectContaining({
      intentId: intent.id, kind: "TRANSFER", provider: "mock-bank", reference: intent.externalReference
    }));
    expect(result).toEqual({
      statusCode: 202,
      body: {
        data: {
          transferRequestId: intent.id,
          status: "PENDING_EXTERNAL",
          correlationId: "corr-1"
        }
      }
    });
  });

  it("replays an idempotent transfer result", async () => {
    const service = new TransfersService(
      {
        $transaction: vi.fn((callback) => callback({}))
      } as never,
      {
        supportedCurrencies: ["USD"]
      } as never,
      {} as never,
      {} as never,
      {
        lock: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue(null),
        begin: vi.fn().mockResolvedValue({
          replay: {
            statusCode: 200,
            body: {
              data: {
                transferRequestId: "transfer-1"
              }
            }
          }
        })
      } as never,
      {
        get: vi.fn()
      } as never,
      {
        enqueue: vi.fn()
      } as never
    );

    await expect(
      service.createTransfer(
        {
          sourceAccountId: "account-source",
          destination: {
            type: "INTERNAL_ACCOUNT",
            accountId: "account-destination"
          },
          amount: {
            currency: "USD",
            minorUnits: 500
          }
        },
        context
      )
    ).resolves.toEqual({
      statusCode: 200,
      body: {
        data: {
          transferRequestId: "transfer-1"
        }
      }
    });
  });

  it("rejects transfers without idempotency", async () => {
    const service = new TransfersService(
      {} as never,
      {
        supportedCurrencies: ["USD"]
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        get: vi.fn()
      } as never,
      {} as never
    );

    await expect(
      service.createTransfer(
        {
          sourceAccountId: "account-source",
          destination: {
            type: "INTERNAL_ACCOUNT",
            accountId: "account-destination"
          },
          amount: {
            currency: "USD",
            minorUnits: 500
          }
        },
        {
          correlationId: "corr-1",
          actor: context.actor
        }
      )
    ).rejects.toBeInstanceOf(AppException);
  });

  it("returns mapped transfer details", async () => {
    const service = new TransfersService(
      {
        transferRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: "transfer-1",
            transferType: "INTERNAL",
            status: "SETTLED",
            amountMinor: 5000n,
            currency: "USD",
            sourceAccountId: "account-source",
            destinationAccountId: "account-destination",
            destinationExternalBankCode: null,
            destinationExternalAccountNumber: null,
            destinationExternalAccountName: null,
            externalReference: null,
            failureReason: null,
            createdAt: new Date("2026-03-15T00:00:00.000Z"),
            settledAt: new Date("2026-03-15T01:00:00.000Z"),
            sourceAccount: {
              customerId: "customer-1"
            },
            destinationAccount: {}
          })
        }
      } as never,
      {
        supportedCurrencies: ["USD"]
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        get: vi.fn()
      } as never,
      {} as never
    );

    await expect(service.getTransferById("transfer-1", context)).resolves.toMatchObject({
      transferRequestId: "transfer-1",
      status: "SETTLED",
      destination: {
        type: "INTERNAL_ACCOUNT",
        accountId: "account-destination"
      }
    });
  });

  it("rejects unsupported external rail providers before persisting the transfer", async () => {
    const service = new TransfersService(
      {
        $transaction: vi.fn()
      } as never,
      {
        supportedCurrencies: ["USD"]
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        get: vi.fn(() => {
          throw new AppException(422, "external_rail_provider_not_supported", "Unsupported provider.");
        })
      } as never,
      {} as never
    );

    await expect(
      service.createTransfer(
        {
          sourceAccountId: "account-source",
          destination: {
            type: "EXTERNAL_BANK",
            provider: "unsupported-bank",
            bankCode: "VCB",
            accountNumber: "12345678",
            accountName: "Receiver"
          },
          amount: {
            currency: "USD",
            minorUnits: 2500
          }
        },
        context
      )
    ).rejects.toMatchObject({
      code: "external_rail_provider_not_supported"
    });
  });

  it("acquires row-level locks on affected accounts before checking source balance", async () => {
    const callOrder: string[] = [];
    const executeRaw = vi.fn().mockImplementation(() => {
      callOrder.push("lock");
      return Promise.resolve(2);
    });
    const tx = {
      $executeRaw: executeRaw,
      account: {
        findUnique: vi
          .fn()
          .mockImplementationOnce(() => {
            callOrder.push("read-source");
            return Promise.resolve({
              id: "00000000-0000-0000-0000-000000000002",
              customerId: "customer-1",
              status: "ACTIVE",
              currency: "VND",
              ledgerAccount: { id: "ledger-source" },
              balanceProjection: { currentMinor: 200_000n }
            });
          })
          .mockResolvedValueOnce({
            id: "00000000-0000-0000-0000-000000000001",
            currency: "VND",
            ledgerAccount: { id: "ledger-destination" }
          })
      },
      transferRequest: {
        create: vi.fn().mockResolvedValue({ id: "transfer-locked-1" }),
        update: vi
          .fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({
            id: "transfer-locked-1",
            status: "SETTLED",
            correlationId: "corr-1"
          })
      }
    } as never;

    const service = new TransfersService(
      { $transaction: vi.fn((callback) => callback(tx)) } as never,
      { supportedCurrencies: ["VND", "USD"] } as never,
      { postJournalEntry: vi.fn().mockResolvedValue(undefined) } as never,
      { recordInTransaction: vi.fn().mockResolvedValue(undefined) } as never,
      {
        lock: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue(null),
        begin: vi.fn().mockResolvedValue({ recordId: "idem-lock-1" }),
        complete: vi.fn().mockResolvedValue(undefined)
      } as never,
      { get: vi.fn() } as never,
      { enqueue: vi.fn() } as never
    );

    await service.createTransfer(
      {
        sourceAccountId: "00000000-0000-0000-0000-000000000002",
        destination: {
          type: "INTERNAL_ACCOUNT",
          accountId: "00000000-0000-0000-0000-000000000001"
        },
        amount: {
          currency: "VND",
          minorUnits: 65_000
        }
      },
      context
    );

    expect(callOrder[0]).toBe("lock");
    expect(callOrder[1]).toBe("read-source");
  });
});
