import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { StorageModule } from "../storage/storage.module";
import {
  WatermarkDraftController,
  WatermarkUploadCapacity,
} from "./watermark-draft.controller";
import { WatermarkDraftService } from "./watermark-draft.service";
import { WatermarkReviewController } from "./watermark-review.controller";
import { WatermarkReviewService } from "./watermark-review.service";

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [WatermarkDraftController, WatermarkReviewController],
  providers: [WatermarkDraftService, WatermarkUploadCapacity, WatermarkReviewService],
  exports: [WatermarkReviewService],
})
export class WatermarkModule {}
