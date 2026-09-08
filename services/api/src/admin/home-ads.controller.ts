import {
  Body,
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
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import { HomeAdsService } from "../home-ads/home-ads.service";
import {
  CreateHomeAdDto,
  HomeAdPageDto,
  HomeAdQueryDto,
  HomeAdTargetsQueryDto,
  HomeAdTargetOptionDto,
  HomeAdViewDto,
  UpdateHomeAdDto,
} from "../home-ads/home-ads.dto";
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
  constructor(@Inject(HomeAdsService) private readonly ads: HomeAdsService) {}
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
