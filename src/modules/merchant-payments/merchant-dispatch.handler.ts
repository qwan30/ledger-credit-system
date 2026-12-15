import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import type { PaymentDispatch } from "@prisma/client";

import { AppConfigService } from "@/common/config/app-config.service";
import { PrismaService } from "@/common/prisma/prisma.service";
import { PaymentDispatchService, type DispatchOutcome } from "@/modules/payment-dispatch/payment-dispatch.service";
import { SyntheticRailClient } from "@/modules/payment-dispatch/synthetic-rail.client";
import {
  syntheticRetryWindowMs,
  type SyntheticRailLookup
} from "@/modules/payment-dispatch/synthetic-rail.protocol";
import { isMerchantTerminal, MerchantObservationsService } from "./merchant-observations.service";
import { hasCurrentCaptureMatch } from "./merchant-payout-evidence";

@Injectable()
export class MerchantDispatchHandler implements OnModuleInit {
  private readonly client: SyntheticRailClient | null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppConfigService) config: AppConfigService,
    @Inject(PaymentDispatchService) private readonly dispatch: PaymentDispatchService,
    @Inject(MerchantObservationsService) private readonly observations: MerchantObservationsService
  ) {
    this.client = config.nodeEnv !== "production" && config.paymentRailSimulatorUrl && config.paymentRailSimulatorToken
      ? new SyntheticRailClient({ origin: config.paymentRailSimulatorUrl, token: config.paymentRailSimulatorToken })
      : null;
  }

  onModuleInit(): void {
    if (!this.client) return;
    for (const kind of ["MERCHANT_CAPTURE", "MERCHANT_REFUND", "MERCHANT_PAYOUT"]) this.dispatch.register(kind, this);
  }

  retryWindowMs(dispatch: PaymentDispatch): number {
    return syntheticRetryWindowMs(dispatch.contractVersion);
  }

  async submit(dispatch: PaymentDispatch): Promise<DispatchOutcome> {
    const command = await this.prisma.merchantPaymentCommand.findUniqueOrThrow({ where: { id: dispatch.intentId } });
    if (isMerchantTerminal(command.status)) return "FINAL";
    if (!this.client || !dispatch.firstSendAt) return "UNKNOWN";
    const parent = command.kind === "MERCHANT_CAPTURE" ? null : await this.prisma.merchantPaymentCommand.findFirstOrThrow({
      where: { orderId: command.orderId, kind: "MERCHANT_CAPTURE", status: "SETTLED" },
      select: { id: true, reference: true }
    });
    if (command.kind === "MERCHANT_PAYOUT" && (!parent || !await hasCurrentCaptureMatch(this.prisma, parent.id))) {
      return "REVIEW";
    }
    const validity = this.retryWindowMs(dispatch) || 120_000;
    const outcome = await this.client.submit({
      kind: command.kind,
      reference: command.reference,
      currency: command.currency,
      amountMinor: command.amountMinor.toString(),
      acceptUntil: new Date(dispatch.firstSendAt.getTime() + validity).toISOString(),
      ...(command.kind === "MERCHANT_CAPTURE" ? { feeMinor: command.providerFeeMinor.toString() } : {}),
      ...(parent ? { parentReference: parent.reference } : {})
    });
    return this.ingest(dispatch.reference, outcome, "SUBMIT");
  }

  async query(dispatch: PaymentDispatch): Promise<DispatchOutcome> {
    const command = await this.prisma.merchantPaymentCommand.findUniqueOrThrow({ where: { id: dispatch.intentId } });
    if (isMerchantTerminal(command.status)) return "FINAL";
    if (!this.client) return "UNKNOWN";
    return this.ingest(dispatch.reference, await this.client.query(dispatch.reference), "QUERY");
  }

  private async ingest(reference: string, outcome: SyntheticRailLookup, source: "SUBMIT" | "QUERY"): Promise<DispatchOutcome> {
    if (outcome.status === "NOT_FOUND") return "UNKNOWN";
    if (outcome.reference !== reference) throw new Error("Synthetic rail returned another merchant command reference.");
    const applied = await this.observations.receive(outcome, source);
    if (applied.disposition === "CONFLICT") return "REVIEW";
    if (isMerchantTerminal(applied.status)) return "FINAL";
    return applied.status === "ACKNOWLEDGED" ? "ACKNOWLEDGED" : "UNKNOWN";
  }
}
