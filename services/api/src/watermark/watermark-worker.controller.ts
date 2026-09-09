import { createHash, timingSafeEqual } from "node:crypto";
import {
  Body,
  CanActivate,
  Controller,
  createParamDecorator,
  ExecutionContext,
  Get,
  Header,
  HttpCode,
  Inject,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiExcludeController } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { RENDER_MAX_OUTPUT_BYTES } from "@lumio/shared";
import { ClaimRenderDto, FailRenderDto } from "./watermark-render.dto";
import { WatermarkRenderService } from "./watermark-render.service";
import { WatermarkUploadCapacity } from "./watermark-draft.controller";

const WorkerLease = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest().headers["x-lumio-render-lease"],
);

@Injectable()
export class WatermarkWorkerGuard implements CanActivate {
  constructor(
    @Inject(WatermarkRenderService)
    private readonly renders: WatermarkRenderService,
  ) {}
  canActivate(context: ExecutionContext) {
    const expected = this.renders.workerKey();
    const given = context.switchToHttp().getRequest().headers[
      "x-lumio-worker-key"
    ];
    if (
      typeof given !== "string" ||
      given.length > 256 ||
      !timingSafeEqual(
        createHash("sha256").update(expected).digest(),
        createHash("sha256").update(given).digest(),
      )
    )
      throw new UnauthorizedException("需要有效执行服务身份");
    return true;
  }
}

@ApiExcludeController()
@UseGuards(WatermarkWorkerGuard)
@Throttle({ default: { limit: 240, ttl: 60000 } })
@Controller("internal/watermark-render")
export class WatermarkWorkerController {
  constructor(
    @Inject(WatermarkRenderService)
    private readonly renders: WatermarkRenderService,
  ) {}
  @Post("claim")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async claim(@Body() body: ClaimRenderDto) {
    return { job: await this.renders.claim(body.workerId) };
  }
  @Post(":id/heartbeat")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  heartbeat(
    @Param("id", ParseUUIDPipe) id: string,
    @WorkerLease(ParseUUIDPipe) lease: string,
  ) {
    return this.renders.heartbeat(id, lease);
  }
  @Post(":id/fail")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  fail(
    @Param("id", ParseUUIDPipe) id: string,
    @WorkerLease(ParseUUIDPipe) lease: string,
    @Body() body: FailRenderDto,
  ) {
    return this.renders.fail(id, lease, body.code);
  }
  @Get(":id/materials/:materialId")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async input(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("materialId", ParseUUIDPipe) materialId: string,
    @WorkerLease(ParseUUIDPipe) lease: string,
  ) {
    return new StreamableFile(await this.renders.input(id, lease, materialId), {
      type: "image/webp",
    });
  }
  @Post(":id/complete")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(
    WatermarkUploadCapacity,
    FileInterceptor("file", {
      limits: {
        fileSize: RENDER_MAX_OUTPUT_BYTES,
        files: 1,
        fields: 0,
        parts: 2,
      },
    }),
  )
  complete(
    @Param("id", ParseUUIDPipe) id: string,
    @WorkerLease(ParseUUIDPipe) lease: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.renders.complete(id, lease, file);
  }
}
