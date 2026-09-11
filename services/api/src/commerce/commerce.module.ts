import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { MembershipModule } from "../membership/membership.module";
import { WalletModule } from "../wallet/wallet.module";
import { AppleIapService } from "./apple-iap.service";
import { AlipayService } from "./alipay.service";
import { AlipayController } from "./alipay.controller";
import { CommerceController } from "./commerce.controller";
import { CommerceService } from "./commerce.service";

@Module({
  imports: [AuthModule, WalletModule, MembershipModule],
  controllers: [CommerceController, AlipayController],
  providers: [CommerceService, AppleIapService, AlipayService],
  exports: [CommerceService],
})
export class CommerceModule {}
