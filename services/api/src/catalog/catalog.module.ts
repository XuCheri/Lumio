import { Module } from "@nestjs/common";

import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { CatalogPreviewService } from "./catalog-preview.service";
import { StorageModule } from "../storage/storage.module";

@Module({
  imports: [StorageModule],
  controllers: [CatalogController],
  providers: [CatalogService, CatalogPreviewService],
  exports: [CatalogService],
})
export class CatalogModule {}
