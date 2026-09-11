import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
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
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CommerceService } from "./commerce.service";
import {
  AlipayOrderDto,
  AlipayPreparedDto,
  AlipayPendingDto,
  OrderCursorDto,
  OrderIdDto,
  OrderViewDto,
} from "./dto";

@ApiTags("commerce")
@Controller("commerce")
export class AlipayController {
  constructor(
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}

  @Post("orders/alipay")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "幂等创建支付宝 APP 订单，返回 RSA2 签名支付串；不直接发放权益",
  })
  @ApiCreatedResponse({ type: AlipayPreparedDto })
  prepare(@CurrentUserId() userId: string, @Body() dto: AlipayOrderDto) {
    return this.commerce.prepareAlipay(userId, dto.skuId, dto.requestId);
  }

  @Get("orders/alipay/pending")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "分页读取当前账号未完成的支付宝订单，用于重装或中断后恢复",
  })
  @ApiOkResponse({ type: AlipayPendingDto })
  pending(@CurrentUserId() userId: string, @Query() dto: OrderCursorDto) {
    return this.commerce.pendingAlipay(userId, dto.cursor);
  }

  @Post("orders/alipay/reconcile")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: "向支付宝查单，核验签名及订单金额后原子履约" })
  @ApiCreatedResponse({ type: OrderViewDto })
  reconcile(@CurrentUserId() userId: string, @Body() dto: OrderIdDto) {
    return this.commerce.reconcileAlipay(userId, dto.orderId);
  }

  @Post("orders/alipay/cancel")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "取消本人未付款支付宝订单；已付款订单仍核验并到账，不进行退款",
  })
  @ApiCreatedResponse({ type: OrderViewDto })
  cancel(@CurrentUserId() userId: string, @Body() dto: OrderIdDto) {
    return this.commerce.cancelAlipay(userId, dto.orderId);
  }

  @Post("alipay/notify")
  @HttpCode(200)
  @Header("Content-Type", "text/plain; charset=utf-8")
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @ApiConsumes("application/x-www-form-urlencoded")
  @ApiOperation({
    summary: "支付宝 RSA2 异步通知；成功处理后才返回纯文本 success",
  })
  @ApiOkResponse({ schema: { type: "string", enum: ["success"] } })
  async notify(@Req() request: Request, @Body() body: unknown) {
    if (!request.is("application/x-www-form-urlencoded"))
      throw new BadRequestException("支付宝通知必须使用表单编码");
    await this.commerce.notifyAlipay(body);
    return "success";
  }
}
