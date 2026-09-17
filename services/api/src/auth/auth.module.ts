import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";

import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { OtpStore } from "./otp.store";
import { SmsService } from "./sms.service";
import { StorageModule } from "../storage/storage.module";
import { ProfileService } from "./profile.service";
import {
  ProfileAvatarController,
  ProfileAvatarPublicController,
  ProfileUploadCapacity,
} from "./profile.controller";

@Module({
  imports: [
    StorageModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_ACCESS_SECRET"),
        signOptions: { expiresIn: "15m" },
      }),
    }),
  ],
  controllers: [
    AuthController,
    ProfileAvatarController,
    ProfileAvatarPublicController,
  ],
  providers: [
    AuthService,
    OtpStore,
    SmsService,
    JwtAuthGuard,
    ProfileService,
    ProfileUploadCapacity,
  ],
  exports: [JwtAuthGuard, JwtModule],
})
export class AuthModule {}
