import {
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
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { defer, finalize } from "rxjs";
import { WATERMARK_ASSET_MAX_BYTES, type WatermarkRecipe } from "@lumio/shared";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { WatermarkDraftService } from "./watermark-draft.service";

class SaveDraftDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({
    minimum: 0,
    maximum: 2147483646,
    description: "0 为新草稿；更新必须带读取时的版本",
  })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  revision!: number;
  @ApiProperty({ maxLength: 80 }) @IsString() @MaxLength(80) title!: string;
  @ApiProperty({ enum: ["draft", "archived"] })
  @IsIn(["draft", "archived"])
  status!: "draft" | "archived";
  @ApiProperty({
    type: Object,
    description:
      "WatermarkRecipe：editorVersion、doc（schemaVersion=1，最多120层/8级）、slots、standardTestSizes、canvasSize。图像仅允许 wm-asset:UUID 引用；完整严格契约见共享 watermark-draft-contract.ts。",
  })
  @IsObject()
  recipe!: WatermarkRecipe;
}
class DraftQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
  @ApiPropertyOptional({ enum: ["draft", "archived"], default: "draft" })
  @IsOptional()
  @IsIn(["draft", "archived"])
  status: "draft" | "archived" = "draft";
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;
}
class DraftSummaryDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: ["draft", "archived"] }) status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() layerCount!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
}
class DraftViewDto extends DraftSummaryDto {
  @ApiProperty({ type: Object }) recipe!: WatermarkRecipe;
}
class DraftPageDto {
  @ApiProperty({ type: [DraftSummaryDto] }) items!: DraftSummaryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
class MaterialViewDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ description: "wm-asset:UUID" }) ref!: string;
  @ApiProperty({ enum: ["image/webp"] }) mime!: string;
  @ApiProperty() bytes!: number;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
  @ApiProperty() sha256!: string;
}
@Injectable()
export class WatermarkUploadCapacity implements NestInterceptor {
  private active = 0;
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return defer(() => {
      if (this.active >= 2)
        throw new HttpException("正在处理其他素材，请稍后上传", 429);
      this.active++;
      return next.handle().pipe(
        finalize(() => {
          this.active--;
        }),
      );
    });
  }
}

@ApiTags("watermark-drafts")
@ApiBearerAuth()
@ApiResponse({ status: 400, description: "输入或素材引用无效" })
@ApiResponse({ status: 401, description: "需要有效用户登录" })
@ApiResponse({ status: 404, description: "资源不存在或不属于当前账号" })
@ApiResponse({ status: 409, description: "版本冲突或请求标识已用于不同内容" })
@ApiResponse({ status: 422, description: "草稿或素材空间上限" })
@ApiResponse({ status: 503, description: "私有存储未配置或校验失败" })
@UseGuards(JwtAuthGuard)
@Controller("me/watermark")
export class WatermarkDraftController {
  constructor(
    @Inject(WatermarkDraftService)
    private readonly drafts: WatermarkDraftService,
  ) {}
  @Get("drafts")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: DraftPageDto })
  list(@CurrentUserId() userId: string, @Query() query: DraftQueryDto) {
    return this.drafts.list(userId, query);
  }
  @Get("drafts/:id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: DraftViewDto })
  get(@CurrentUserId() userId: string, @Param("id") id: string) {
    return this.drafts.get(userId, id);
  }
  @Put("drafts/:id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "保存当前用户的私有流程草稿，幂等且校验版本；不发布商品",
  })
  @ApiOkResponse({ type: DraftViewDto })
  save(
    @CurrentUserId() userId: string,
    @Param("id") id: string,
    @Body() input: SaveDraftDto,
  ) {
    return this.drafts.save(userId, id, input);
  }
  @Put("materials/:id")
  @UseInterceptors(
    WatermarkUploadCapacity,
    FileInterceptor("file", {
      limits: {
        fileSize: WATERMARK_ASSET_MAX_BYTES,
        files: 1,
        fields: 0,
        parts: 2,
      },
    }),
  )
  @Header("Cache-Control", "no-store")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file"],
      properties: {
        file: {
          type: "string",
          format: "binary",
          description:
            "PNG/JPEG/静态 WebP，最大8MB、单边4096px；归一化为无损WebP",
        },
      },
    },
  })
  @ApiOkResponse({ type: MaterialViewDto })
  upload(
    @CurrentUserId() userId: string,
    @Param("id") id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException("请选择素材图片");
    return this.drafts.upload(userId, id, file);
  }
  @Get("materials/:id/content")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOkResponse({
    description: "当前用户私有素材；需 Bearer，不接受 URL 令牌",
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async content(@CurrentUserId() userId: string, @Param("id") id: string) {
    return new StreamableFile(await this.drafts.readMaterial(userId, id), {
      type: "image/webp",
      disposition: "attachment; filename=watermark-material.webp",
    });
  }
}
