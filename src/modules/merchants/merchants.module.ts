import { Module } from "@nestjs/common";

import { InMemoryMerchantsRepository } from "@/modules/merchants/in-memory-merchants.repository";
import { MerchantsController } from "@/modules/merchants/merchants.controller";
import { MERCHANTS_REPOSITORY } from "@/modules/merchants/merchants.repository";
import { MerchantsService } from "@/modules/merchants/merchants.service";

@Module({
  controllers: [MerchantsController],
  providers: [
    InMemoryMerchantsRepository,
    {
      provide: MERCHANTS_REPOSITORY,
      useExisting: InMemoryMerchantsRepository
    },
    MerchantsService
  ],
  exports: [MerchantsService]
})
export class MerchantsModule {}
