import { Transform, Type } from "class-transformer";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { CustomerLedgerKind, CustomerOrderStatus } from "@lumio/shared";
import type { CustomerLedgerQuery, CustomerOrderQuery } from "@lumio/shared";
const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
export class CustomerPageQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}
export class CustomerQueryDto extends CustomerPageQueryDto {
  @ApiPropertyOptional({
    description: "ID、光水号精确匹配或昵称包含",
    maxLength: 80,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ enum: ["active", "deleted"] })
  @IsOptional()
  @IsIn(["active", "deleted"])
  status?: "active" | "deleted";
}
export class CustomerDateQueryDto extends CustomerPageQueryDto {
  @ApiPropertyOptional({
    format: "date-time",
    description: "包含边界，UTC ISO 时间",
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/)
  from?: string;
  @ApiPropertyOptional({
    format: "date-time",
    description: "包含边界，UTC ISO 时间",
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/)
  to?: string;
}
export class CustomerOrderQueryDto extends CustomerDateQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: "订单 ID 精确匹配" })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  userId?: string;
  @ApiPropertyOptional({ enum: CustomerOrderStatus.options })
  @IsOptional()
  @IsIn(CustomerOrderStatus.options)
  status?: CustomerOrderQuery["status"];
}
export class CustomerLedgerQueryDto extends CustomerDateQueryDto {
  @ApiPropertyOptional({ enum: CustomerLedgerKind.options })
  @IsOptional()
  @IsIn(CustomerLedgerKind.options)
  kind?: CustomerLedgerQuery["kind"];
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  orderId?: string;
}

export class CustomerSummaryDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String }) nickname!: string;
  @ApiProperty({ type: String, nullable: true }) lumioNo!: string | null;
  @ApiProperty({ type: String, nullable: true }) maskedPhone!: string | null;
  @ApiProperty({ type: String, format: "date-time" }) createdAt!: string;
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  deletedAt!: string | null;
}

export class CustomerWalletDto {
  @ApiProperty({ type: Number }) diamonds!: number;
  @ApiProperty({ type: Number }) gachaTickets!: number;
  @ApiProperty({ type: String, format: "date-time" }) updatedAt!: string;
}

export class CustomerMembershipDto {
  @ApiProperty({ type: String }) tier!: string;
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  expiresAt!: string | null;
}

export class CustomerDetailDto extends CustomerSummaryDto {
  @ApiProperty({ type: CustomerWalletDto, nullable: true })
  wallet!: CustomerWalletDto | null;
  @ApiProperty({ type: CustomerMembershipDto, nullable: true })
  membership!: CustomerMembershipDto | null;
  @ApiProperty({ type: Number }) orderCount!: number;
  @ApiProperty({ type: Number }) ledgerCount!: number;
  @ApiProperty({ type: Number }) assetCount!: number;
}

export class CustomerOrderDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String }) userId!: string;
  @ApiProperty({ type: String }) kind!: string;
  @ApiProperty({ type: String }) skuId!: string;
  @ApiProperty({
    type: Number,
    description: "订单金额，单位为元（当前整数元模型）",
  })
  amountCny!: number;
  @ApiProperty({ type: String, enum: CustomerOrderStatus.options })
  status!: string;
  @ApiProperty({ type: String, format: "date-time" }) createdAt!: string;
  @ApiProperty({ type: String, nullable: true, format: "date-time" }) paidAt!:
    | string
    | null;
  @ApiProperty({ type: String, nullable: true }) channel!: string | null;
}

export class CustomerOrderDetailDto extends CustomerOrderDto {
  @ApiProperty({ type: CustomerSummaryDto }) user!: CustomerSummaryDto;
  @ApiProperty({ type: String, nullable: true }) externalId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  paymentCreatedAt!: string | null;
}

export class CustomerLedgerDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String, enum: CustomerLedgerKind.options })
  kind!: string;
  @ApiProperty({ type: String }) title!: string;
  @ApiProperty({ type: Number }) diamonds!: number;
  @ApiProperty({ type: Number }) tickets!: number;
  @ApiProperty({ type: Number }) balanceDiamonds!: number;
  @ApiProperty({ type: Number }) balanceTickets!: number;
  @ApiProperty({ type: String }) referenceType!: string;
  @ApiProperty({ type: String }) referenceId!: string;
  @ApiProperty({ type: String, nullable: true }) linkedOrderId!: string | null;
  @ApiProperty({ type: String, format: "date-time" }) createdAt!: string;
}

export class CustomerAssetDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String }) productId!: string;
  @ApiProperty({ type: String }) title!: string;
  @ApiProperty({ type: String }) status!: string;
  @ApiProperty({ type: String }) kind!: string;
  @ApiProperty({ type: String }) traceId!: string;
  @ApiProperty({ type: String, format: "date-time" }) acquiredAt!: string;
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  expiresAt!: string | null;
  @ApiProperty({ type: Number, nullable: true }) remainingUses!: number | null;
}

export class CustomersPageDto {
  @ApiProperty({ type: CustomerSummaryDto, isArray: true })
  items!: CustomerSummaryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class CustomerOrdersPageDto {
  @ApiProperty({ type: CustomerOrderDto, isArray: true })
  items!: CustomerOrderDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class CustomerLedgerPageDto {
  @ApiProperty({ type: CustomerLedgerDto, isArray: true })
  items!: CustomerLedgerDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class CustomerAssetsPageDto {
  @ApiProperty({ type: CustomerAssetDto, isArray: true })
  items!: CustomerAssetDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
