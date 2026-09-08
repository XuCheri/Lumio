import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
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
import {
  CooperationDto,
  CooperationLookupDto,
  CooperationPageDto,
  CooperationQueryDto,
  SetCooperationDto,
} from "./cooperation.dto";
import { CooperationService } from "./cooperation.service";

@ApiTags("admin-cooperation")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@Controller("admin")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class CooperationController {
  constructor(
    @Inject(CooperationService)
    private readonly cooperation: CooperationService,
  ) {}

  @Get("merchants/:id/artists")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CooperationPageDto })
  artists(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: CooperationQueryDto,
  ) {
    return this.cooperation.list("merchants", id, query);
  }
  @Get("artists/:id/merchants")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CooperationPageDto })
  merchants(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: CooperationQueryDto,
  ) {
    return this.cooperation.list("artists", id, query);
  }
  @Get("merchants/:merchantId/artists/:artistId")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CooperationLookupDto })
  get(
    @Param("merchantId", new ParseUUIDPipe()) merchantId: string,
    @Param("artistId", new ParseUUIDPipe()) artistId: string,
  ) {
    return this.cooperation.get(merchantId, artistId);
  }
  @Put("merchants/:merchantId/artists/:artistId")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiConflictResponse()
  @ApiOkResponse({ type: CooperationDto })
  set(
    @Param("merchantId", new ParseUUIDPipe()) merchantId: string,
    @Param("artistId", new ParseUUIDPipe()) artistId: string,
    @Body() input: SetCooperationDto,
    @Req() request: AdminRequest,
  ) {
    return this.cooperation.set(
      merchantId,
      artistId,
      input,
      request.adminProfile!.id,
    );
  }
}
