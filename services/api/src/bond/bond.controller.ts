import { Body, Controller, Get, Inject, Post, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { BondAcceptDto, BondInviteDto, BondViewDto } from "./dto";
import { BondService } from "./bond.service";

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("me/bond")
export class BondController {
  constructor(@Inject(BondService) private readonly bonds: BondService) {}

  @Get()
  @ApiOperation({ summary: "当前绑定状态（未绑定返回 none）" })
  @ApiOkResponse({ type: BondViewDto })
  getBond(@CurrentUserId() userId: string) {
    return this.bonds.getBond(userId);
  }

  @Post("invite")
  @ApiOperation({ summary: "生成或刷新自己的绑定邀请码" })
  @ApiOkResponse({ type: BondViewDto })
  invite(@CurrentUserId() userId: string, @Body() dto: BondInviteDto) {
    return this.bonds.invite(userId, dto.type);
  }

  @Post("accept")
  @ApiOperation({ summary: "用对方邀请码完成绑定" })
  @ApiOkResponse({ type: BondViewDto })
  accept(@CurrentUserId() userId: string, @Body() dto: BondAcceptDto) {
    return this.bonds.accept(userId, dto.code);
  }

  @Post("release")
  @ApiOperation({ summary: "解除当前生效绑定" })
  @ApiOkResponse({ type: BondViewDto })
  release(@CurrentUserId() userId: string) {
    return this.bonds.release(userId);
  }
}
