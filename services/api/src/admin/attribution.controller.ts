import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiCookieAuth,
  ApiOkResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from "@nestjs/swagger";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import { AttributionService } from "./attribution.service";
import {
  AttributionQueryDto,
  AttributionPageDto,
  AttributionRecordDto,
  SetProductArtistsDto,
  SetPoolMerchantDto,
} from "./attribution.dto";
@ApiTags("admin-attribution")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@ApiConflictResponse()
@Controller("admin/attribution")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class AttributionController {
  constructor(
    @Inject(AttributionService)
    private readonly attribution: AttributionService,
  ) {}
  @Get("products")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AttributionPageDto })
  products(@Query() query: AttributionQueryDto) {
    return this.attribution.list("products", query);
  }
  @Get("products/:id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AttributionRecordDto })
  getproducts(@Param("id") id: string) {
    return this.attribution.get("products", id);
  }
  @Put("products/:id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AttributionRecordDto })
  setproducts(
    @Param("id") id: string,
    @Body() input: SetProductArtistsDto,
    @Req() request: AdminRequest,
  ) {
    return this.attribution.setArtists(id, input, request.adminProfile!.id);
  }
  @Get("pools")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AttributionPageDto })
  pools(@Query() query: AttributionQueryDto) {
    return this.attribution.list("pools", query);
  }
  @Get("pools/:id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AttributionRecordDto })
  getpools(@Param("id") id: string) {
    return this.attribution.get("pools", id);
  }
  @Put("pools/:id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AttributionRecordDto })
  setpools(
    @Param("id") id: string,
    @Body() input: SetPoolMerchantDto,
    @Req() request: AdminRequest,
  ) {
    return this.attribution.setMerchant(id, input, request.adminProfile!.id);
  }
}
