import {
  BadRequestException,
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Header,
  HttpException,
  Inject,
  Injectable,
  NestInterceptor,
  Param,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiProperty,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { defer, finalize } from "rxjs";
import {
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_SIZE,
  PROFILE_AVATAR_UUID_PATTERN,
} from "@lumio/shared";
import { CurrentUserId } from "./current-user.decorator";
import { UploadProfileAvatarDto } from "./dto";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { ProfileService } from "./profile.service";

class ProfileAvatarViewDto {
  @ApiProperty({
    format: "uuid",
    minLength: 36,
    maxLength: 36,
    pattern: `^${PROFILE_AVATAR_UUID_PATTERN}$`,
  })
  id!: string;
  @ApiProperty({ enum: ["ready"] }) status!: string;
  @ApiProperty({
    format: "uri-reference",
    pattern: `^/api/profile/avatars/${PROFILE_AVATAR_UUID_PATTERN}$`,
  })
  avatarUrl!: string;
  @ApiProperty({
    format: "uri-reference",
    pattern: `^/api/auth/me/avatars/${PROFILE_AVATAR_UUID_PATTERN}$`,
  })
  previewUrl!: string;
  @ApiProperty({ type: "integer", enum: [PROFILE_AVATAR_SIZE] }) width!: number;
  @ApiProperty({ type: "integer", enum: [PROFILE_AVATAR_SIZE] })
  height!: number;
  @ApiProperty({
    type: "integer",
    minimum: 1,
    maximum: PROFILE_AVATAR_MAX_BYTES,
  })
  bytes!: number;
  @ApiProperty({ enum: ["image/webp"] }) mime!: string;
}
@Injectable()
export class ProfileUploadCapacity implements NestInterceptor {
  private active = 0;
  intercept(_context: ExecutionContext, next: CallHandler) {
    return defer(() => {
      if (this.active >= 2)
        throw new HttpException("正在处理其他头像，请稍后重试", 429);
      this.active++;
      return next.handle().pipe(
        finalize(() => {
          this.active--;
        }),
      );
    });
  }
}
@ApiTags("profile")
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@Controller("auth/me/avatars")
@UseGuards(JwtAuthGuard)
export class ProfileAvatarController {
  constructor(
    @Inject(ProfileService) private readonly profiles: ProfileService,
  ) {}
  @Post()
  @Header("Cache-Control", "no-store")
  @UseInterceptors(
    ProfileUploadCapacity,
    FileInterceptor("file", {
      limits: {
        fileSize: PROFILE_AVATAR_MAX_BYTES,
        files: 1,
        fields: 1,
        parts: 3,
        fieldSize: 100,
      },
    }),
  )
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file", "requestId"],
      properties: {
        file: {
          type: "string",
          format: "binary",
          description:
            "静态JPEG/PNG/WebP，不超过8388608字节、24000000像素；自动校正方向、移除元数据，中心裁切为512×512 WebP",
        },
        requestId: {
          type: "string",
          format: "uuid",
          description:
            "同一原文件重试复用；响应id为其小写形式，暂存不会自动发布",
        },
      },
    },
  })
  @ApiCreatedResponse({ type: ProfileAvatarViewDto })
  @ApiConflictResponse()
  @ApiPayloadTooLargeResponse()
  @ApiTooManyRequestsResponse()
  upload(
    @CurrentUserId() userId: string,
    @Body() input: UploadProfileAvatarDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException("请选择头像图片");
    return this.profiles.uploadAvatar(userId, input.requestId, file);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiParam({ name: "id", format: "uuid", description: "小写UUID" })
  @ApiOkResponse({
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async preview(@CurrentUserId() userId: string, @Param("id") id: string) {
    return new StreamableFile(await this.profiles.readAvatar(userId, id), {
      type: "image/webp",
      disposition: 'inline; filename="avatar.webp"',
    });
  }
}
@ApiTags("profile")
@Controller("profile/avatars")
export class ProfileAvatarPublicController {
  constructor(
    @Inject(ProfileService) private readonly profiles: ProfileService,
  ) {}
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiParam({ name: "id", format: "uuid", description: "小写UUID" })
  @ApiNotFoundResponse({
    description: "头像未保存为有效账号的当前头像，或账号已注销",
  })
  @ApiOkResponse({
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async image(@Param("id") id: string) {
    return new StreamableFile(await this.profiles.publicAvatar(id), {
      type: "image/webp",
      disposition: 'inline; filename="avatar.webp"',
    });
  }
}
