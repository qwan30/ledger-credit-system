import { Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";

import { Public } from "@/common/auth/public.decorator";
import { z } from "zod";
import { parseSchema } from "@/common/http/parse-schema";
import { ExternalRailService } from "@/modules/transfers/external-rail.service";

@Controller("integrations/external-rails")
export class ExternalRailController {
  constructor(@Inject(ExternalRailService) private readonly externalRailService: ExternalRailService) {}

  @Public()
  @HttpCode(202)
  @Post(":provider/events")
  async ingestProviderEvent(@Req() request: FastifyRequest & { params: { provider: string } }) {
    const provider = parseSchema(z.string().min(1).max(64).regex(/^[a-z0-9-]+$/), request.params.provider);
    this.externalRailService.authenticateCallback(provider, {
      secret: request.headers["x-external-rail-secret"], signature: request.headers["x-rail-signature"]
    }, request.body);

    return {
      data: await this.externalRailService.ingestProviderEvent(provider, request.body)
    };
  }
}
