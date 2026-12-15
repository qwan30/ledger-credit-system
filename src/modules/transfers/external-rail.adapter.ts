export type ExternalRailEventType = "ACKNOWLEDGED" | "SETTLED" | "FAILED";

export interface ExternalRailTransfer {
  transferRequestId: string;
  externalReference: string;
  destinationExternalAccountNumber: string | null;
  amountMinor?: bigint;
  currency?: string;
  acceptUntil?: Date;
}

export interface NormalizedExternalRailEvent {
  provider: string;
  providerEventId: string;
  transferRequestId?: string;
  externalReference?: string;
  eventType: ExternalRailEventType;
  payload: Record<string, unknown>;
  failureReason?: string;
  amountMinor?: bigint;
  currency?: string;
  effectiveAt?: Date;
  rawPayload?: Record<string, unknown>;
}

export interface ExternalRailAdapter {
  readonly provider: string;
  readonly contractVersion?: string;
  retryWindowMs?(contractVersion: string): number;
  readonly hasAuthoritativeLookup?: boolean;
  submitTransfer(transfer: ExternalRailTransfer): Promise<NormalizedExternalRailEvent[]>;
  normalizeInboundEvent(payload: unknown): Promise<NormalizedExternalRailEvent>;
  reconcileTransfer(transfer: ExternalRailTransfer): Promise<NormalizedExternalRailEvent | null>;
}
