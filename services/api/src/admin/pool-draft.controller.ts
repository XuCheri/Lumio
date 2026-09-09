import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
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
  ApiServiceUnavailableResponse,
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
import { PoolDraftService } from "./pool-draft.service";
import { PoolPublishingService } from "./pool-publishing.service";
import {
  PublishPoolDto,
  SetPoolAvailabilityDto,
  PoolPublicationHistoryDto,
} from "./pool-draft.dto";
import {
  CreatePoolDraftDto,
  PoolDraftPageDto,
  PoolDraftQueryDto,
  PoolDraftViewDto,
  UpdatePoolDraftDto,
} from "./pool-draft.dto";

@ApiTags("admin-pool-drafts")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiConflictResponse()
@ApiNotFoundResponse()
@Controller("admin/pool-drafts")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class PoolDraftController {
  constructor(
    @Inject(PoolDraftService) private readonly drafts: PoolDraftService,
    @Inject(PoolPublishingService)
    private readonly publishing: PoolPublishingService,
  ) {}
  @Post(":id/publish")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: PoolDraftViewDto })
  @ApiServiceUnavailableResponse({
    description: "私有存储或素材完整性检查未通过；修复后可用原请求重试",
  })
  publish(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() data: PublishPoolDto,
    @Req() request: AdminRequest,
  ) {
    return this.publishing.publish(id, data, request.adminProfile.id);
  }
  @Put(":id/availability")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PoolDraftViewDto })
  availability(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() data: SetPoolAvailabilityDto,
    @Req() request: AdminRequest,
  ) {
    return this.publishing.setAvailability(id, data, request.adminProfile.id);
  }
  @Get(":id/publications")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: [PoolPublicationHistoryDto] })
  history(@Param("id", ParseUUIDPipe) id: string) {
    return this.publishing.history(id);
  }
  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PoolDraftPageDto })
  list(@Query() query: PoolDraftQueryDto) {
    return this.drafts.list(query);
  }
  @Get(":id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PoolDraftViewDto })
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.drafts.get(id);
  }
  @Post()
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: PoolDraftViewDto })
  create(@Body() data: CreatePoolDraftDto, @Req() request: AdminRequest) {
    return this.drafts.create(data, request.adminProfile.id);
  }
  @Put(":id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PoolDraftViewDto })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() data: UpdatePoolDraftDto,
    @Req() request: AdminRequest,
  ) {
    return this.drafts.update(id, data, request.adminProfile.id);
  }
}
