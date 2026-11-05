import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from "@nestjs/swagger";
import { IsIn, IsInt, IsUUID, Max, Min, ValidateIf } from "class-validator";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { WebsitePublicationPaymentService } from "./website-publication-payment.service";

export class PrepareWebsitePaymentDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({ type: "integer", minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
  @ApiProperty({ enum: ["pc", "wap"] }) @IsIn(["pc", "wap"]) terminal!:
    | "pc"
    | "wap";
}
export class WebsitePaymentCursorDto {
  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_o, v) => v !== undefined)
  @IsUUID()
  cursor?: string;
}
export class WebsitePaymentOrderDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
  @ApiProperty({ format: "uuid" }) publicationId!: string;
  @ApiProperty({ type: "integer" }) publicationRevision!: number;
  @ApiProperty({ type: "integer", minimum: 1 }) amountFen!: number;
  @ApiProperty({ enum: ["pc", "wap"] }) terminal!: "pc" | "wap";
  @ApiProperty({ enum: ["pending", "paid", "closed", "paid_review_required"] })
  status!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) expiresAt!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) paidAt!:
    | string
    | null;
}
export class WebsitePaymentConfigDto {
  @ApiProperty({ enum: ["paid_publication"] }) mode!: string;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: "integer", nullable: true }) priceFen!: number | null;
  @ApiProperty({ enum: ["pc", "wap"], isArray: true }) terminals!: string[];
  @ApiProperty() message!: string;
}
export class PreparedWebsitePaymentDto {
  @ApiProperty({ type: WebsitePaymentOrderDto }) order!: WebsitePaymentOrderDto;
  @ApiProperty() checkoutUrl!: string;
}
export class WebsitePaymentResultDto {
  @ApiProperty({ type: WebsitePaymentOrderDto }) order!: WebsitePaymentOrderDto;
  @ApiProperty() publicationStatus!: string;
  @ApiProperty() message!: string;
}
export class WebsitePaymentStateDto extends WebsitePaymentConfigDto {
  @ApiProperty() paid!: boolean;
  @ApiProperty() waived!: boolean;
  @ApiProperty({ type: WebsitePaymentOrderDto, nullable: true })
  order!: WebsitePaymentOrderDto | null;
}
export class WebsitePaymentPageDto {
  @ApiProperty({ type: WebsitePaymentOrderDto, isArray: true })
  items!: WebsitePaymentOrderDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}
@ApiTags("website-payments")
@Controller("website/payments")
export class PublicWebsitePaymentController {
  constructor(
    @Inject(WebsitePublicationPaymentService)
    private readonly payment: WebsitePublicationPaymentService,
  ) {}
  @Get("config")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WebsitePaymentConfigDto })
  config() {
    return this.payment.config();
  }
  @Post("alipay/notify")
  @HttpCode(200)
  @Header("Content-Type", "text/plain; charset=utf-8")
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @ApiConsumes("application/x-www-form-urlencoded")
  @ApiOkResponse({ schema: { type: "string", enum: ["success"] } })
  async notify(@Req() req: Request, @Body() body: unknown) {
    if (!req.is("application/x-www-form-urlencoded"))
      throw new BadRequestException("支付通知必须使用表单编码");
    await this.payment.notify(body);
    return "success";
  }
}
@ApiTags("website-payments")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("website/me")
export class OwnedWebsitePaymentController {
  constructor(
    @Inject(WebsitePublicationPaymentService)
    private readonly payment: WebsitePublicationPaymentService,
  ) {}
  @Get("publications/:id/payment")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WebsitePaymentStateDto })
  state(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.payment.state(userId, id);
  }
  @Post("publications/:id/payment")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiCreatedResponse({ type: PreparedWebsitePaymentDto })
  prepare(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: PrepareWebsitePaymentDto,
  ) {
    return this.payment.prepare(userId, id, input);
  }
  @Get("publication-payments")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WebsitePaymentPageDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: WebsitePaymentCursorDto,
  ) {
    return this.payment.list(userId, query.cursor);
  }
  @Post("publication-payments/:id/reconcile")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOkResponse({ type: WebsitePaymentResultDto })
  reconcile(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.payment.reconcile(userId, id);
  }
  @Post("publication-payments/:id/cancel")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({ type: WebsitePaymentResultDto })
  cancel(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.payment.cancel(userId, id);
  }
}
