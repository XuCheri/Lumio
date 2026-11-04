import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { AuthModule } from "../auth/auth.module";
import {
  AdminWebsitePublicationController,
  OwnedWebsitePublicationController,
  PublicWebsitePublicationController,
} from "./website-publication.controller";
import { WebsitePublicationService } from "./website-publication.service";

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [
    PublicWebsitePublicationController,
    OwnedWebsitePublicationController,
    AdminWebsitePublicationController,
  ],
  providers: [WebsitePublicationService],
  exports: [WebsitePublicationService],
})
export class WebsitePublicationModule {}
