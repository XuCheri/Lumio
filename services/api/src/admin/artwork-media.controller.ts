import {
  BadRequestException,
  Body,
  CallHandler,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Header,
  HttpException,
  Inject,
  Injectable,
  NestInterceptor,
  Param,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsUUID, Max, Min } from "class-validator";
import { defer, finalize } from "rxjs";
import { ARTWORK_MAX_BYTES } from "@lumio/shared";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import { ArtworkMediaService } from "./artwork-media.service";

class UploadDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({ minimum: 0, maximum: 2147483646 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483646)
  revision!: number;
}
export class ArtworkUploadViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ["pending", "ready", "failed", "discarded"] })
  status!: string;
  @ApiProperty() current!: boolean;
  @ApiProperty() cleanupComplete!: boolean;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty() fileName!: string;
  @ApiProperty() mime!: string;
  @ApiProperty() bytes!: number;
  @ApiProperty() sha256!: string;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
  @ApiProperty() previewSha256!: string;
  @ApiProperty() previewBytes!: number;
  @ApiProperty() previewWidth!: number;
  @ApiProperty() previewHeight!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ type: String, nullable: true }) previewUrl!: string | null;
}
class ArtworkMediaViewDto {
  @ApiProperty() productId!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() canUpload!: boolean;
  @ApiProperty({ type: String, nullable: true }) blockedReason!: string | null;
  @ApiProperty() storageConfigured!: boolean;
  @ApiPropertyOptional({ type: ArtworkUploadViewDto, nullable: true })
  current!: ArtworkUploadViewDto | null;
  @ApiProperty({ type: ArtworkUploadViewDto, isArray: true })
  uploads!: ArtworkUploadViewDto[];
}

@Injectable()
export class ArtworkUploadCapacity implements NestInterceptor {
  private active = 0;
  intercept(_context: ExecutionContext, next: CallHandler) {
    return defer(() => {
      if (this.active >= 2)
        throw new HttpException("正在处理其他图片，请稍后上传", 429);
      this.active++;
      return next.handle().pipe(
        finalize(() => {
          this.active--;
        }),
      );
    });
  }
}

@ApiTags("admin-artwork-media")
@ApiCookieAuth("adminSession")
@Controller("admin/artworks/:productId/media")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class ArtworkMediaController {
  constructor(
    @Inject(ArtworkMediaService) private readonly media: ArtworkMediaService,
  ) {}
  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: ArtworkMediaViewDto })
  get(@Param("productId") id: string) {
    return this.media.get(id);
  }

  @Post()
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @UseInterceptors(
    ArtworkUploadCapacity,
    FileInterceptor("file", {
      limits: {
        fileSize: ARTWORK_MAX_BYTES,
        files: 1,
        fields: 2,
        fieldSize: 256,
        // Busboy emits partsLimit when it reaches this value; files/fields still cap content at 1 + 2.
        parts: 4,
      },
    }),
  )
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["requestId", "revision", "file"],
      properties: {
        requestId: { type: "string", format: "uuid" },
        revision: { type: "integer", minimum: 0 },
        file: { type: "string", format: "binary" },
      },
    },
  })
  @ApiCreatedResponse({ type: ArtworkUploadViewDto })
  upload(
    @Param("productId") id: string,
    @Body() input: UploadDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AdminRequest,
  ) {
    if (!file) throw new BadRequestException("请选择需要上传的图片");
    return this.media.upload(id, input, file, request.adminProfile.id);
  }

  @Get(":uploadId/preview")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOkResponse({
    description: "仅后台会话可读的 WebP 预览，不返回母版",
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async preview(
    @Param("productId") id: string,
    @Param("uploadId") uploadId: string,
  ) {
    return new StreamableFile(await this.media.preview(id, uploadId), {
      type: "image/webp",
      disposition: "inline",
    });
  }

  @Delete(":uploadId")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: ArtworkUploadViewDto })
  discard(
    @Param("productId") id: string,
    @Param("uploadId") uploadId: string,
    @Req() request: AdminRequest,
  ) {
    return this.media.discard(id, uploadId, request.adminProfile.id);
  }
}
