import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Length, Max, Min } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

const LEDGER_KINDS = [
  "buyer_top_up",
  "direct_purchase_debit",
  "gacha_draw_debit",
  "platform_fee_credit",
  "creator_pending_credit",
  "refund_credit",
  "settlement_paid",
] as const;

export class WalletDto {
  @ApiProperty({ type: String })
  userId!: string;

  @ApiProperty({ type: Number, minimum: 0 })
  diamonds!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  gachaTickets!: number;

  @ApiProperty({
    type: Number,
    minimum: 0,
    description: "当前模型尚未启用现金余额，固定返回 0",
  })
  balanceCny!: number;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: string;
}

export class LedgerQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    type: String,
    description: "上一页响应返回的本人记录 ID",
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  cursor?: string;
}

export class LedgerEntryDto {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String, enum: LEDGER_KINDS })
  kind!: (typeof LEDGER_KINDS)[number];

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: Number })
  diamonds!: number;

  @ApiProperty({ type: Number })
  tickets!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "该条流水提交后的钻石余额",
  })
  balanceDiamonds!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: "该条流水提交后的抽取券余额",
  })
  balanceTickets!: number | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "仅在核对同账号真实订单后返回",
  })
  orderId!: string | null;
  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: string;
}

export class LedgerPageDto {
  @ApiProperty({ type: LedgerEntryDto, isArray: true })
  items!: LedgerEntryDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}

/** 仅开发环境可用：把钻石直接记入账本，方便联调抽卡。生产环境会拒绝。 */
export class DevGrantDto {
  @ApiProperty({ type: Number, minimum: 1, maximum: 10_000, example: 330 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  diamonds!: number;

  @ApiPropertyOptional({
    type: String,
    example: "充值 ¥30（开发到账）",
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  title?: string;
}
