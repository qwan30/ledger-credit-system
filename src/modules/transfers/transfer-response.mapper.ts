import { Money } from "@/common/money/money";

export interface MappableTransferRecord {
  id: string;
  transferType?: string;
  status: string;
  amountMinor: bigint;
  currency: string;
  sourceAccountId: string;
  destinationAccountId: string | null;
  destinationExternalBankCode: string | null;
  destinationExternalAccountNumber: string | null;
  destinationExternalAccountName: string | null;
  externalReference: string | null;
  externalRailProvider: string | null;
  failureReason: string | null;
  createdAt: Date;
  settledAt?: Date | null;
}

export function mapTransferResponse(transfer: MappableTransferRecord, defaultExternalProvider: string) {
  const isInternal =
    transfer.transferType === "INTERNAL" ||
    (transfer.transferType === undefined && Boolean(transfer.destinationAccountId));
  const resolvedProvider = isInternal ? null : (transfer.externalRailProvider ?? defaultExternalProvider);

  return {
    transferRequestId: transfer.id,
    status: transfer.status,
    amount: Money.fromMinorUnits(transfer.currency, transfer.amountMinor).toJSON(),
    sourceAccountId: transfer.sourceAccountId,
    destination: isInternal
      ? {
          type: "INTERNAL_ACCOUNT" as const,
          accountId: transfer.destinationAccountId
        }
      : {
          type: "EXTERNAL_BANK" as const,
          provider: resolvedProvider,
          bankCode: transfer.destinationExternalBankCode,
          accountNumber: transfer.destinationExternalAccountNumber,
          accountName: transfer.destinationExternalAccountName
        },
    externalReference: transfer.externalReference,
    externalRailProvider: resolvedProvider ?? (transfer.externalRailProvider ?? defaultExternalProvider),
    failureReason: transfer.failureReason,
    createdAt: transfer.createdAt.toISOString(),
    settledAt: transfer.settledAt?.toISOString()
  };
}
