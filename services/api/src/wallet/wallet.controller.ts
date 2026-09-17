import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DevGrantDto, LedgerPageDto, LedgerQueryDto, WalletDto } from "./dto";
import { WalletService } from "./wallet.service";

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("me")
export class WalletController {
  constructor(@Inject(WalletService) private readonly wallet: WalletService) {}

  @Get("wallet")
  @ApiOperation({ summary: "当前用户钱包（缺失时安全初始化）" })
  @ApiOkResponse({ type: WalletDto })
  getWallet(@CurrentUserId() userId: string): Promise<WalletDto> {
    return this.wallet.getWallet(userId);
  }

  @Get("ledger")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "当前用户账本（游标分页）" })
  @ApiOkResponse({ type: LedgerPageDto })
  getLedger(
    @CurrentUserId() userId: string,
    @Query() query: LedgerQueryDto,
  ): Promise<LedgerPageDto> {
    return this.wallet.getLedger(userId, query.limit, query.cursor);
  }

  @Post("wallet/dev-grant")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "开发环境钻石入账（生产拒绝）",
  })
  @ApiCreatedResponse({ type: WalletDto })
  grantDiamonds(
    @CurrentUserId() userId: string,
    @Body() dto: DevGrantDto,
  ): Promise<WalletDto> {
    return this.wallet.grantDiamonds(userId, dto.diamonds, dto.title);
  }
}
