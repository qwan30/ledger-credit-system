import type { Prisma, PrismaClient, TransferStatus } from "@prisma/client";

const historyLimit = 50;
const providerEventSelect = {
  id: true, provider: true, providerEventId: true, eventType: true, createdAt: true
} satisfies Prisma.ExternalTransferEventSelect;

const nextChecks = {
  VERIFY_SUBMISSION: "Verify submission and provider receipt before using Ops redrive or reconciliation.",
  WAIT_FOR_PROVIDER: "Check the provider reference for a terminal outcome. Acknowledgement confirms receipt only.",
  CHECK_PROVIDER_STATEMENT: "Compare the committed status and journal with the provider statement if one is available."
};

function conflictingEventType(status: TransferStatus): "FAILED" | "SETTLED" | undefined {
  if (status === "SETTLED") return "FAILED";
  if (status === "FAILED" || status === "COMPENSATED") return "SETTLED";
  return undefined;
}

function formatProviderEvent(event: Prisma.ExternalTransferEventGetPayload<{ select: typeof providerEventSelect }>) {
  return { ...event, createdAt: event.createdAt.toISOString() };
}

export async function readReconciliationEvidence(
  prisma: PrismaClient,
  transferRequestId: string,
  defaultProvider: string
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const transfer = await tx.transferRequest.findFirst({
      where: { id: transferRequestId, transferType: "INTERBANK" },
      select: {
        id: true, status: true, createdAt: true, externalRailProvider: true, externalReference: true,
        amountMinor: true, currency: true, lastExternalReconciliationAttemptAt: true
      }
    });
    if (!transfer) return null;

    const provider = transfer.externalRailProvider ?? defaultProvider;
    const providerScope = { transferRequestId, provider };
    const providerEventOrder = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.ExternalTransferEventOrderByWithRelationInput[];

    const acknowledgement = await tx.externalTransferEvent.findFirst({
      where: { ...providerScope, eventType: "ACKNOWLEDGED" },
      select: { id: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }]
    });
    const conflictType = conflictingEventType(transfer.status);
    const conflictingEvent = conflictType
      ? await tx.externalTransferEvent.findFirst({
          where: { ...providerScope, eventType: conflictType },
          select: providerEventSelect,
          orderBy: providerEventOrder
        })
      : null;

    const providerEvents = await tx.externalTransferEvent.findMany({
      where: { transferRequestId },
      select: providerEventSelect,
      orderBy: providerEventOrder,
      take: historyLimit + 1
    });
    const journal = await tx.journalEntry.findMany({
      where: { transferRequestId },
      select: {
        id: true, effectiveAt: true, sourceOperationType: true,
        postings: {
          select: {
            id: true, direction: true, amountMinor: true, currency: true,
            ledgerAccount: { select: { category: true } }
          },
          orderBy: { id: "asc" }
        }
      },
      orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
      take: historyLimit + 1
    });
    const audit = await tx.auditEvent.findMany({
      where: { resourceType: "transfer_request", resourceId: transferRequestId },
      select: { id: true, actionType: true, occurredAt: true },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: historyLimit + 1
    });

    let decisionCode: keyof typeof nextChecks = "CHECK_PROVIDER_STATEMENT";
    if (transfer.status === "PENDING_EXTERNAL") {
      decisionCode = acknowledgement ? "WAIT_FOR_PROVIDER" : "VERIFY_SUBMISSION";
    }

    return {
      transfer: {
        ...transfer,
        externalRailProvider: provider,
        amountMinor: transfer.amountMinor.toString(),
        createdAt: transfer.createdAt.toISOString(),
        lastExternalReconciliationAttemptAt: transfer.lastExternalReconciliationAttemptAt?.toISOString() ?? null
      },
      providerAcknowledgementEventId: acknowledgement?.id ?? null,
      conflictingTerminalEvent: conflictingEvent ? formatProviderEvent(conflictingEvent) : null,
      providerEvents: providerEvents.slice(0, historyLimit).map(formatProviderEvent),
      journal: journal.slice(0, historyLimit).map((entry) => ({
        ...entry,
        effectiveAt: entry.effectiveAt.toISOString(),
        postings: entry.postings.map((posting) => ({ ...posting, amountMinor: posting.amountMinor.toString() }))
      })),
      audit: audit.slice(0, historyLimit).map((entry) => ({ ...entry, occurredAt: entry.occurredAt.toISOString() })),
      truncated: {
        providerEvents: providerEvents.length > historyLimit,
        journal: journal.length > historyLimit,
        audit: audit.length > historyLimit
      },
      decisionCode,
      nextCheck: nextChecks[decisionCode]
    };
  }, { isolationLevel: "RepeatableRead" });
}
