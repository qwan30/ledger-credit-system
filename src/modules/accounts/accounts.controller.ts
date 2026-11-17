import { Controller, Get, Inject, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { z } from "zod";

import { Roles } from "@/common/auth/roles.decorator";
import { parseSchema } from "@/common/http/parse-schema";
import { getRequestContext } from "@/common/http/request-context";
import { AccountsService } from "@/modules/accounts/accounts.service";

const ledgerEntriesQuerySchema = z.object({
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

@Controller("accounts")
@Roles("CUSTOMER", "OPS", "AUDITOR", "ADMIN")
export class AccountsController {
  constructor(@Inject(AccountsService) private readonly accountsService: AccountsService) {}

  @Get(":accountId/balance")
  async getBalance(@Req() request: FastifyRequest & { params: { accountId: string } }) {
    return {
      data: await this.accountsService.getBalance(request.params.accountId, getRequestContext(request))
    };
  }

  @Get(":accountId/ledger-entries")
  async getLedgerEntries(
    @Req() request: FastifyRequest & { params: { accountId: string } },
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string
  ) {
    const parsedQuery = parseSchema(ledgerEntriesQuerySchema, {
      ...(cursor !== undefined ? { cursor } : {}),
      ...(limit !== undefined ? { limit } : {})
    });

    const result = await this.accountsService.getLedgerEntries(
      request.params.accountId,
      getRequestContext(request),
      parsedQuery.cursor,
      parsedQuery.limit
    );

    return {
      data: result.items,
      meta: {
        nextCursor: result.nextCursor
      }
    };
  }
}
