import { Global, Module } from "@nestjs/common";

import { PaymentDispatchService } from "./payment-dispatch.service";

@Global()
@Module({
  providers: [PaymentDispatchService],
  exports: [PaymentDispatchService]
})
export class PaymentDispatchModule {}
