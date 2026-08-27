import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { BondController } from "./bond.controller";
import { BondService } from "./bond.service";

@Module({
  imports: [AuthModule],
  controllers: [BondController],
  providers: [BondService],
})
export class BondModule {}
