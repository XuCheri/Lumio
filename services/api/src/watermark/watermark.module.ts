import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { StorageModule } from "../storage/storage.module";
import {
  WatermarkDraftController,
  WatermarkUploadCapacity,
} from "./watermark-draft.controller";
import { WatermarkDraftService } from "./watermark-draft.service";

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [WatermarkDraftController],
  providers: [WatermarkDraftService, WatermarkUploadCapacity],
})
export class WatermarkModule {}
