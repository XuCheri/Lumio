import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { WalletController } from "./wallet.controller";
import { AccountFinanceService } from "./account-finance.service";
import { AccountFinanceController } from "./account-finance.controller";
import { WalletService } from "./wallet.service";

@Module({
  imports: [AuthModule],
  controllers: [WalletController, AccountFinanceController],
  providers: [WalletService, AccountFinanceService],
  exports: [WalletService],
})
export class WalletModule {}
