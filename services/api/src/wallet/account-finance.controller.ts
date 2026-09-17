import {
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { LedgerQueryDto } from "./dto";
import { AccountFinanceService } from "./account-finance.service";
import {
  OwnOrderDetailDto,
  OwnOrderPageDto,
  OwnOrderQueryDto,
} from "./account-finance.dto";

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiBadRequestResponse({ description: "查询参数或本人分页游标无效" })
@ApiUnauthorizedResponse({ description: "账号未登录或已注销" })
@Controller("me/orders")
export class AccountFinanceController {
  constructor(
    @Inject(AccountFinanceService)
    private readonly finance: AccountFinanceService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "本人历史订单（保存的金额与状态，不重算现价）" })
  @ApiOkResponse({ type: OwnOrderPageDto })
  list(@CurrentUserId() userId: string, @Query() query: OwnOrderQueryDto) {
    return this.finance.list(userId, query);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "本人订单及该订单关联的到账流水" })
  @ApiOkResponse({ type: OwnOrderDetailDto })
  @ApiNotFoundResponse({ description: "订单不存在" })
  detail(
    @CurrentUserId() userId: string,
    @Param("id") id: string,
    @Query() query: LedgerQueryDto,
  ) {
    return this.finance.detail(userId, id, query);
  }
}
