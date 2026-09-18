import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { StorageModule } from "../storage/storage.module";
import { AssetsController } from "./assets.controller";
import { AssetLibraryService } from "./asset-library.service";
import { AssetLibraryController } from "./asset-library.controller";
import { AssetsService } from "./assets.service";

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [AssetsController, AssetLibraryController],
  providers: [AssetsService, AssetLibraryService],
})
export class AssetsModule {}
