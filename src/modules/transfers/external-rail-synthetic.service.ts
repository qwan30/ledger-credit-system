import { Inject, Injectable } from "@nestjs/common";

import { AppConfigService } from "@/common/config/app-config.service";
import { AppException } from "@/common/errors/app-exception";
import { SyntheticRailClient } from "@/modules/payment-dispatch/synthetic-rail.client";
import {
  SYNTHETIC_RAIL_PROVIDER, syntheticRailResultSchema, syntheticRetryWindowMs, type SyntheticRailResult
} from "@/modules/payment-dispatch/synthetic-rail.protocol";
import type { ExternalRailAdapter, ExternalRailTransfer, NormalizedExternalRailEvent } from "./external-rail.adapter";

@Injectable()
export class ExternalRailSyntheticService implements ExternalRailAdapter {
  readonly provider = SYNTHETIC_RAIL_PROVIDER;
  readonly hasAuthoritativeLookup = true;
  private readonly client: SyntheticRailClient | undefined;

  constructor(@Inject(AppConfigService) private readonly config: AppConfigService) {
    const { paymentRailSimulatorUrl: origin, paymentRailSimulatorToken: token } = config;
    if (origin && token) this.client = new SyntheticRailClient({ origin, token });
  }

  get enabled(): boolean {
    return this.client !== undefined;
  }

  get contractVersion(): string {
    return this.config.paymentRailSimulatorContract;
  }

  retryWindowMs(contractVersion: string): number {
    return syntheticRetryWindowMs(contractVersion);
  }

  async submitTransfer(transfer: ExternalRailTransfer): Promise<NormalizedExternalRailEvent[]> {
    if (transfer.amountMinor === undefined || !transfer.currency || !transfer.acceptUntil) {
      throw new Error("Synthetic transfer is missing its amount, currency, or admission deadline.");
    }
    const result = await this.getClient().submit({
      reference: transfer.externalReference,
      kind: "TRANSFER",
      amountMinor: transfer.amountMinor.toString(),
      currency: transfer.currency,
      acceptUntil: transfer.acceptUntil.toISOString()
    });
    if (result.reference !== transfer.externalReference) throw new Error("Unexpected provider reference.");
    return [this.normalize(result)];
  }

  async reconcileTransfer(transfer: ExternalRailTransfer): Promise<NormalizedExternalRailEvent | null> {
    const result = await this.getClient().query(transfer.externalReference);
    if (result.status === "NOT_FOUND") return null;
    if (result.reference !== transfer.externalReference) throw new Error("Unexpected provider reference.");
    return this.normalize(result);
  }

  normalizeInboundEvent(payload: unknown): Promise<NormalizedExternalRailEvent> {
    const result = syntheticRailResultSchema.safeParse(payload);
    if (!result.success) throw new AppException(422, "invalid_provider_event", "Provider event did not match the rail schema.");
    return Promise.resolve(this.normalize(result.data));
  }

  private normalize(result: SyntheticRailResult): NormalizedExternalRailEvent {
    const rejected = result.status === "REJECTED";
    return {
      provider: this.provider,
      providerEventId: result.eventId,
      externalReference: result.reference,
      eventType: result.status === "REJECTED" ? "FAILED" : result.status,
      amountMinor: BigInt(result.amountMinor),
      currency: result.currency,
      effectiveAt: new Date(result.effectiveAt),
      rawPayload: result,
      payload: result,
      ...(rejected ? { failureReason: "Synthetic rail rejected the transfer." } : {})
    };
  }

  private getClient(): SyntheticRailClient {
    if (!this.client) throw new Error("Synthetic transfer rail is unconfigured.");
    return this.client;
  }
}
