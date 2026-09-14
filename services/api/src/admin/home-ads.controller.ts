import {
  Body,
  BadRequestException,
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import { FileInterceptor } from "@nestjs/platform-express";
import { defer, finalize } from "rxjs";
import { HOME_AD_IMAGE_MAX_BYTES } from "@lumio/shared";
import { HomeAdImagesService } from "../home-ads/home-ad-images.service";
import { HomeAdsService } from "../home-ads/home-ads.service";
import {
  CreateHomeAdDto,
  UploadHomeAdImageDto,
  HomeAdImageViewDto,
  HomeAdPageDto,
  HomeAdQueryDto,
  HomeAdTargetsQueryDto,
  HomeAdTargetOptionDto,
  HomeAdViewDto,
  UpdateHomeAdDto,
} from "../home-ads/home-ads.dto";
@Injectable()
export class HomeAdUploadCapacity implements NestInterceptor {
  private active = 0;
  intercept(_context: ExecutionContext, next: CallHandler) {
    return defer(() => {
      if (this.active >= 2)
        throw new HttpException("正在处理其他广告图片，请稍后重试", 429);
      this.active++;
      return next.handle().pipe(
        finalize(() => {
          this.active--;
        }),
      );
    });
  }
}

@ApiTags("admin-home-ads")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiConflictResponse()
@ApiNotFoundResponse()
@Controller("admin/home-ads")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class HomeAdsController {
  constructor(
    @Inject(HomeAdsService) private readonly ads: HomeAdsService,
    @Inject(HomeAdImagesService) private readonly images: HomeAdImagesService,
  ) {}

  @Post(":adId/images")
  @AdminRoles("owner")
  @UseInterceptors(
    HomeAdUploadCapacity,
    FileInterceptor("file", {
      limits: {
        fileSize: HOME_AD_IMAGE_MAX_BYTES,
        files: 1,
        fields: 1,
        parts: 3,
        fieldSize: 100,
      },
    }),
  )
  @Header("Cache-Control", "no-store")
  @ApiParam({ name: "adId", format: "uuid" })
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
            "静态 JPEG/PNG/WebP，不超过 8388608 字节、24000000 像素；自动校正方向、移除元数据并输出最长边 2048 像素以内的 WebP",
        },
        requestId: {
          type: "string",
          format: "uuid",
          description:
            "本次上传的客户端 UUID，同一广告和原文件重试时复用；响应 id 为其小写形式，不同文件复用返回 409",
        },
      },
    },
  })
  @ApiCreatedResponse({ type: HomeAdImageViewDto })
  @ApiPayloadTooLargeResponse({ description: "上传文件超过 8 MiB" })
  @ApiTooManyRequestsResponse({ description: "图片处理容量或请求频率已达上限" })
  upload(
    @Param("adId") adId: string,
    @Body() input: UploadHomeAdImageDto,
    @Req() request: AdminRequest,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException("请选择广告图片");
    return this.images.upload(
      adId,
      input.requestId,
      file,
      request.adminProfile.id,
    );
  }

  @Get(":adId/images/:imageId")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiParam({ name: "adId", format: "uuid" })
  @ApiParam({ name: "imageId", format: "uuid" })
  @ApiOkResponse({
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async preview(
    @Param("adId") adId: string,
    @Param("imageId") imageId: string,
  ) {
    return new StreamableFile(await this.images.read(adId, imageId), {
      type: "image/webp",
      disposition: 'inline; filename="home-ad.webp"',
    });
  }

  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: HomeAdPageDto })
  list(@Query() query: HomeAdQueryDto) {
    return this.ads.list(query);
  }
  @Get("targets")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: [HomeAdTargetOptionDto] })
  targets(@Query() query: HomeAdTargetsQueryDto) {
    return this.ads.targets(query);
  }
  @Get(":id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: HomeAdViewDto })
  get(@Param("id") id: string) {
    return this.ads.get(id);
  }
  @Post()
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: HomeAdViewDto })
  create(@Body() data: CreateHomeAdDto, @Req() request: AdminRequest) {
    return this.ads.create(data, request.adminProfile.id);
  }
  @Put(":id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: HomeAdViewDto })
  update(
    @Param("id") id: string,
    @Body() data: UpdateHomeAdDto,
    @Req() request: AdminRequest,
  ) {
    return this.ads.update(id, data, request.adminProfile.id);
  }
}
