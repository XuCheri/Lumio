import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional } from "class-validator";
import { OwnOrderStatus } from "@lumio/shared";
import { LedgerPageDto, LedgerQueryDto } from "./dto";

export class OwnOrderQueryDto extends LedgerQueryDto {
  @ApiPropertyOptional({ enum: OwnOrderStatus.options })
  @IsOptional()
  @IsIn(OwnOrderStatus.options)
  status?: OwnOrderStatus;
}
export class OwnOrderSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() skuId!: string;
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: "下单时保存的人民币元金额",
  })
  amountCny!: number;
  @ApiProperty({ enum: OwnOrderStatus.options }) status!: OwnOrderStatus;
  @ApiProperty({ type: String, nullable: true }) channel!: string | null;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) paidAt!:
    | string
    | null;
}
export class OwnOrderPageDto {
  @ApiProperty({ type: [OwnOrderSummaryDto] }) items!: OwnOrderSummaryDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}
export class OwnOrderDetailDto {
  @ApiProperty({ type: OwnOrderSummaryDto }) order!: OwnOrderSummaryDto;
  @ApiProperty({ type: LedgerPageDto }) ledger!: LedgerPageDto;
}
