import { AttributionController } from "./attribution.controller";
import { AttributionService } from "./attribution.service";
import { Module } from "@nestjs/common";
import { AdminAuthController, AdminController } from "./admin.controller";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminSessionGuard,
} from "./admin.guard";
import { AdminService } from "./admin.service";
import { SupplyController } from "./supply.controller";
import { SupplyService } from "./supply.service";
import { CooperationController } from "./cooperation.controller";
import { CooperationService } from "./cooperation.service";

@Module({
  controllers: [
    AttributionController,
    AdminAuthController,
    AdminController,
    SupplyController,
    CooperationController,
  ],
  providers: [
    AttributionService,
    AdminService,
    SupplyService,
    CooperationService,
    AdminSessionGuard,
    AdminRoleGuard,
    AdminOriginGuard,
  ],
  exports: [AdminService, AdminSessionGuard, AdminRoleGuard, AdminOriginGuard],
})
export class AdminModule {}
