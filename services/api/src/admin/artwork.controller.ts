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
import { ArtworkService } from "./artwork.service";
import {
  ArtworkPageDto,
  ArtworkQueryDto,
  ArtworkViewDto,
  CreateArtworkDto,
  UpdateArtworkDto,
} from "./artwork.dto";

@ApiTags("admin-artworks")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@ApiConflictResponse()
@Controller("admin/artworks")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class ArtworkController {
  constructor(
    @Inject(ArtworkService) private readonly artworks: ArtworkService,
  ) {}
  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: ArtworkPageDto })
  list(@Query() query: ArtworkQueryDto) {
    return this.artworks.list(query);
  }
  @Get(":id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: ArtworkViewDto })
  get(@Param("id") id: string) {
    return this.artworks.get(id);
  }
  @Post()
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: ArtworkViewDto })
  create(@Body() input: CreateArtworkDto, @Req() request: AdminRequest) {
    return this.artworks.create(input, request.adminProfile.id);
  }
  @Put(":id")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: ArtworkViewDto })
  update(
    @Param("id") id: string,
    @Body() input: UpdateArtworkDto,
    @Req() request: AdminRequest,
  ) {
    return this.artworks.update(id, input, request.adminProfile.id);
  }
}
