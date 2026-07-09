import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";

/** 根模块。后续限界上下文(identity/catalog/gacha/order-ledger/social/watermark)在此挂载。 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    HealthModule,
  ],
})
export class AppModule {}
