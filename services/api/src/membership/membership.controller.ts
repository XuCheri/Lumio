import { Controller, Get, Inject, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { MembershipViewDto } from "./dto";
import { MembershipService } from "./membership.service";

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("me")
export class MembershipController {
  constructor(
    @Inject(MembershipService) private readonly membership: MembershipService,
  ) {}

  @Get("membership")
  @ApiOperation({ summary: "当前会员档位、到期时间与每日免费配额" })
  @ApiOkResponse({ type: MembershipViewDto })
  getMembership(@CurrentUserId() userId: string) {
    return this.membership.getMembership(userId);
  }
}
