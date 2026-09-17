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
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import { WatermarkProductService } from "./watermark-product.service";
import {
  AddWatermarkProductVersionDto,
  CreateWatermarkProductDto,
  UpdateWatermarkProductDto,
  WatermarkProductPageDto,
  WatermarkProductQueryDto,
  WatermarkProductVersionViewDto,
  WatermarkProductViewDto,
} from "./watermark-product.dto";
@ApiTags("admin-watermark-products")
@ApiCookieAuth("adminSession")
@ApiResponse({ status: 400, description: "商品参数无效" })
@ApiResponse({ status: 401, description: "需要有效后台会话" })
@ApiResponse({ status: 403, description: "角色或来源无权限" })
@ApiResponse({ status: 404, description: "商品、版本或审核来源不存在" })
@ApiResponse({
  status: 409,
  description: "版本冲突、重复来源、状态变化或作者不可用",
})
@ApiResponse({ status: 422, description: "商品版本数量已达上限" })
@UseGuards(AdminSessionGuard, AdminOriginGuard, AdminRoleGuard)
@Controller("admin/watermark-products")
export class WatermarkProductController {
  constructor(
    @Inject(WatermarkProductService)
    private readonly products: WatermarkProductService,
  ) {}
  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkProductPageDto })
  list(@Query() query: WatermarkProductQueryDto) {
    return this.products.list(query);
  }
  @Get(":id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkProductViewDto })
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.products.get(id);
  }
  @Post()
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: WatermarkProductViewDto })
  create(@Body() body: CreateWatermarkProductDto, @Req() req: AdminRequest) {
    return this.products.create(req.adminProfile.id, body);
  }
  @Put(":id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkProductViewDto })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateWatermarkProductDto,
    @Req() req: AdminRequest,
  ) {
    return this.products.update(req.adminProfile.id, id, body);
  }
  @Post(":id/versions")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: WatermarkProductViewDto })
  addVersion(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: AddWatermarkProductVersionDto,
    @Req() req: AdminRequest,
  ) {
    return this.products.addVersion(req.adminProfile.id, id, body);
  }
  @Get(":id/versions/:versionId")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkProductVersionViewDto })
  version(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("versionId", ParseUUIDPipe) versionId: string,
  ) {
    return this.products.version(id, versionId);
  }
}
