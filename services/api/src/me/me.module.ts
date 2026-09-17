import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CatalogModule } from "../catalog/catalog.module";
import { MeController } from "./me.controller";
import { PoolCollectionsService } from "./pool-collections.service";

@Module({
  imports: [AuthModule, CatalogModule],
  controllers: [MeController],
  providers: [PoolCollectionsService],
})
export class MeModule {}
