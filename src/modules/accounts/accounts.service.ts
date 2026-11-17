import { Inject, Injectable } from "@nestjs/common";

import { assertCustomerOwnsResource } from "@/common/auth/authorization";
import { AppException } from "@/common/errors/app-exception";
import type { RequestContext } from "@/common/http/request-context";
import { Money } from "@/common/money/money";
import { decodeCursor, encodeCursor } from "@/common/pagination/cursor";
import { PrismaService } from "@/common/prisma/prisma.service";
import { AuditService } from "@/modules/audit/audit.service";

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 100;

@Injectable()
export class AccountsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly auditService: AuditService
  ) {}

  async getBalance(accountId: string, context: RequestContext) {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      include: {
        customer: true,
        balanceProjection: true
      }
    });

    if (!account) {
      throw new AppException(404, "account_not_found", "Account was not found.");
    }

    assertCustomerOwnsResource(context, account.customerId);

    await this.auditService.record(context, {
      actionType: "account.balance_viewed",
      resourceType: "account",
      resourceId: account.id
    });

    return {
      accountId: account.id,
      amount: Money.fromMinorUnits(account.currency, account.balanceProjection?.currentMinor ?? 0n).toJSON(),
      status: account.status
    };
  }

  async getLedgerEntries(accountId: string, context: RequestContext, cursor?: string, limit = DEFAULT_PAGE_LIMIT) {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId }
    });

    if (!account) {
      throw new AppException(404, "account_not_found", "Account was not found.");
    }

    assertCustomerOwnsResource(context, account.customerId);

    const effectiveLimit =
      Number.isFinite(limit) ? Math.min(Math.max(1, Math.trunc(limit)), MAX_PAGE_LIMIT) : DEFAULT_PAGE_LIMIT;
    const decodedCursor = decodeCursor(cursor);
    const statementLines = await this.prisma.accountStatementProjection.findMany({
      where: {
        accountId,
        ...(decodedCursor
          ? {
              OR: [
                {
                  effectiveAt: {
                    lt: new Date(decodedCursor.effectiveAt)
                  }
                },
                {
                  effectiveAt: new Date(decodedCursor.effectiveAt),
                  id: {
                    lt: decodedCursor.id
                  }
                }
              ]
            }
          : {})
      },
      include: {
        journalEntry: true
      },
      orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
      take: effectiveLimit + 1
    });

    await this.auditService.record(context, {
      actionType: "account.ledger_entries_viewed",
      resourceType: "account",
      resourceId: accountId
    });

    const hasMore = statementLines.length > effectiveLimit;
    const items = statementLines.slice(0, effectiveLimit).map((line) => ({
      accountId: line.accountId,
      journalEntryId: line.journalEntryId,
      postingId: line.postingId,
      effectiveAt: line.effectiveAt.toISOString(),
      amount: Money.fromMinorUnits(line.currency, line.amountMinor).toJSON(),
      direction: line.direction,
      runningBalanceMinor: Money.toSafeNumber(line.runningBalanceMinor),
      sourceOperationType: line.journalEntry.sourceOperationType
    }));
    const next = hasMore ? statementLines[effectiveLimit] : undefined;

    return {
      items,
      nextCursor: next
        ? encodeCursor({
            effectiveAt: next.effectiveAt.toISOString(),
            id: next.id
          })
        : undefined
    };
  }
}
