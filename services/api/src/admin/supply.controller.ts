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
  ArtistPageDto,
  ArtistProfileDto,
  CreateArtistDto,
  CreateMerchantDto,
  MerchantPageDto,
  MerchantProfileDto,
  SupplyQueryDto,
  UpdateArtistDto,
  UpdateMerchantDto,
} from "./supply.dto";
import { SupplyService } from "./supply.service";

@ApiTags("admin-supply")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse({ description: "后台会话失效" })
@ApiForbiddenResponse({ description: "角色或 Origin 不允许" })
@ApiBadRequestResponse({ description: "字段不合法或包含额外字段" })
@Controller("admin")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class SupplyController {
  constructor(@Inject(SupplyService) private readonly supply: SupplyService) {}

  @Get("merchants")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: MerchantPageDto })
  merchants(@Query() query: SupplyQueryDto) {
    return this.supply.list("merchant", query);
  }

  @Get("artists")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: ArtistPageDto })
  artists(@Query() query: SupplyQueryDto) {
    return this.supply.list("artist", query);
  }

  @Get("merchants/:id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiNotFoundResponse()
  @ApiOkResponse({ type: MerchantProfileDto })
  merchant(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.supply.get("merchant", id);
  }

  @Get("artists/:id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiNotFoundResponse()
  @ApiOkResponse({ type: ArtistProfileDto })
  artist(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.supply.get("artist", id);
  }

  @Post("merchants")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiConflictResponse()
  @ApiCreatedResponse({ type: MerchantProfileDto })
  createMerchant(
    @Body() input: CreateMerchantDto,
    @Req() request: AdminRequest,
  ) {
    return this.supply.create("merchant", input, request.adminProfile!.id);
  }

  @Post("artists")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiConflictResponse()
  @ApiCreatedResponse({ type: ArtistProfileDto })
  createArtist(@Body() input: CreateArtistDto, @Req() request: AdminRequest) {
    return this.supply.create("artist", input, request.adminProfile!.id);
  }

  @Put("merchants/:id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiConflictResponse()
  @ApiNotFoundResponse()
  @ApiOkResponse({ type: MerchantProfileDto })
  updateMerchant(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: UpdateMerchantDto,
    @Req() request: AdminRequest,
  ) {
    return this.supply.update("merchant", id, input, request.adminProfile!.id);
  }

  @Put("artists/:id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiConflictResponse()
  @ApiNotFoundResponse()
  @ApiOkResponse({ type: ArtistProfileDto })
  updateArtist(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: UpdateArtistDto,
    @Req() request: AdminRequest,
  ) {
    return this.supply.update("artist", id, input, request.adminProfile!.id);
  }
}
