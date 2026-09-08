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
} from "./admin.guard";
import { CustomerService } from "./customer.service";
import {
  CustomerAssetsPageDto,
  CustomerDetailDto,
  CustomerLedgerPageDto,
  CustomerLedgerQueryDto,
  CustomerOrderDetailDto,
  CustomerOrderQueryDto,
  CustomerOrdersPageDto,
  CustomerPageQueryDto,
  CustomerQueryDto,
  CustomersPageDto,
} from "./customer.dto";

@ApiTags("admin-customers")
@ApiCookieAuth("adminSession")
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiBadRequestResponse()
@ApiNotFoundResponse()
@Controller("admin")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
@AdminRoles("owner")
export class CustomerController {
  constructor(
    @Inject(CustomerService) private readonly customers: CustomerService,
  ) {}
  @Get("users")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CustomersPageDto })
  list(@Query() query: CustomerQueryDto) {
    return this.customers.list(query);
  }
  @Get("users/:id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CustomerDetailDto })
  get(@Param("id") id: string) {
    return this.customers.get(id);
  }
  @Get("users/:id/ledger")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CustomerLedgerPageDto })
  ledger(@Param("id") id: string, @Query() query: CustomerLedgerQueryDto) {
    return this.customers.ledger(id, query);
  }
  @Get("users/:id/assets")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CustomerAssetsPageDto })
  assets(@Param("id") id: string, @Query() query: CustomerPageQueryDto) {
    return this.customers.assets(id, query);
  }
  @Get("orders")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CustomerOrdersPageDto })
  orders(@Query() query: CustomerOrderQueryDto) {
    return this.customers.orders(query);
  }
  @Get("orders/:id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: CustomerOrderDetailDto })
  order(@Param("id") id: string) {
    return this.customers.order(id);
  }
}
