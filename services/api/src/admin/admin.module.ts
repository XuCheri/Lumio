import { Module } from "@nestjs/common";
import { AdminAuthController, AdminController } from "./admin.controller";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminSessionGuard,
} from "./admin.guard";
import { AdminService } from "./admin.service";

@Module({
  controllers: [AdminAuthController, AdminController],
  providers: [
    AdminService,
    AdminSessionGuard,
    AdminRoleGuard,
    AdminOriginGuard,
  ],
  exports: [AdminService, AdminSessionGuard, AdminRoleGuard, AdminOriginGuard],
})
export class AdminModule {}
