import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { MembershipModule } from "../membership/membership.module";
import { WalletModule } from "../wallet/wallet.module";
import { AppleIapService } from "./apple-iap.service";
import { CommerceController } from "./commerce.controller";
import { CommerceService } from "./commerce.service";

@Module({
  imports: [AuthModule, WalletModule, MembershipModule],
  controllers: [CommerceController],
  providers: [CommerceService, AppleIapService],
  exports: [CommerceService],
})
export class CommerceModule {}
