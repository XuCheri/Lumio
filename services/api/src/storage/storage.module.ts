import { Module } from "@nestjs/common";

import { PrismaModule } from "../prisma/prisma.module";
import { StorageService } from "./storage.service";
import { ObjectStorage } from "./object-storage";

@Module({
  imports: [PrismaModule],
  providers: [StorageService, ObjectStorage],
  exports: [StorageService, ObjectStorage],
})
export class StorageModule {}
