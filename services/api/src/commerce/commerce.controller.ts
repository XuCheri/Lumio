import { Body, Controller, Get, Inject, Post, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { CommerceSku } from "@lumio/shared";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CommerceService } from "./commerce.service";
import {
  CommerceStatusDto,
  ConfirmAppleDto,
  CreateOrderDto,
  OrderViewDto,
  RecoverAppleDto,
} from "./dto";

@ApiTags("commerce")
@Controller("commerce")
export class CommerceController {
  constructor(
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}

  @Get("catalog")
  @ApiOperation({ summary: "钻石档位与会员 SKU（含 Apple productId）" })
  catalog(): CommerceSku[] {
    return this.commerce.catalog();
  }

  @Get("status")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "各支付/存储/登录渠道就绪状态（只返回缺失的环境变量名）",
  })
  @ApiOkResponse({ type: CommerceStatusDto })
  status(): CommerceStatusDto {
    return this.commerce.status();
  }

  @Post("orders")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "创建待支付订单；渠道凭证缺失时 503 并列出环境变量名",
  })
  @ApiCreatedResponse({ type: OrderViewDto })
  createOrder(
    @CurrentUserId() userId: string,
    @Body() dto: CreateOrderDto,
  ): Promise<OrderViewDto> {
    return this.commerce.createOrder(userId, dto.skuId, dto.channel);
  }

  @Post("orders/apple")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "验证 Apple 签名、购买绑定和交易状态并原子履约" })
  @ApiBadRequestResponse({
    description: "票据无效，或订单支付渠道不是 Apple IAP",
  })
  @ApiConflictResponse({
    description:
      "支付交易已绑定其他订单、订单已变更或当前状态不可履约；不重复发放权益",
  })
  @ApiCreatedResponse({ type: OrderViewDto })
  confirmApple(
    @CurrentUserId() userId: string,
    @Body() dto: ConfirmAppleDto,
  ): Promise<OrderViewDto> {
    return this.commerce.confirmApple(userId, dto.orderId, dto.transactionId);
  }

  @Post("orders/apple/recover")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "按购买 UUID 恢复当前账号的 Apple 交易，验签后幂等履约",
  })
  @ApiCreatedResponse({ type: OrderViewDto })
  recoverApple(
    @CurrentUserId() userId: string,
    @Body() dto: RecoverAppleDto,
  ): Promise<OrderViewDto> {
    return this.commerce.recoverApple(
      userId,
      dto.appAccountToken,
      dto.transactionId,
    );
  }
}
