import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

import { AssetsModule } from "./assets/assets.module";
import { AuthModule } from "./auth/auth.module";
import { CatalogModule } from "./catalog/catalog.module";
import { CommerceModule } from "./commerce/commerce.module";
import { validateEnvironment } from "./config/env";
import { GachaModule } from "./gacha/gacha.module";
import { HealthModule } from "./health/health.module";
import { MembershipModule } from "./membership/membership.module";
import { BondModule } from "./bond/bond.module";
import { PrismaModule } from "./prisma/prisma.module";
import { WalletModule } from "./wallet/wallet.module";
import { AdminModule } from "./admin/admin.module";
import { WatermarkModule } from "./watermark/watermark.module";
import { MeModule } from "./me/me.module";
import { WebsitePublicationModule } from "./website-publications/website-publication.module";

/** 根模块。后续限界上下文(identity/catalog/gacha/order-ledger/social/watermark)在此挂载。 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === "test",
      validate: validateEnvironment,
    }),
    // 基础频控:每 IP 每 60s 最多 60 次(登录/发码类接口后续按需收紧)
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    PrismaModule,
    AdminModule,
    WatermarkModule,
    AuthModule,
    CatalogModule,
    MeModule,
    WebsitePublicationModule,
    WalletModule,
    AssetsModule,
    GachaModule,
    MembershipModule,
    BondModule,
    CommerceModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
