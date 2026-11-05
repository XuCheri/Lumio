import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { AuthModule } from "../auth/auth.module";
import {
  AdminWebsitePublicationController,
  OwnedWebsitePublicationController,
  PublicWebsitePublicationController,
} from "./website-publication.controller";
import { WebsitePublicationService } from "./website-publication.service";

import { WebsiteAlipayService } from "./website-alipay.service";
import { WebsitePublicationPaymentService } from "./website-publication-payment.service";
import {
  PublicWebsitePaymentController,
  OwnedWebsitePaymentController,
} from "./website-publication-payment.controller";

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [
    PublicWebsitePaymentController,
    OwnedWebsitePaymentController,
    PublicWebsitePublicationController,
    OwnedWebsitePublicationController,
    AdminWebsitePublicationController,
  ],
  providers: [
    WebsitePublicationService,
    WebsiteAlipayService,
    WebsitePublicationPaymentService,
  ],
  exports: [WebsitePublicationService],
})
export class WebsitePublicationModule {}
