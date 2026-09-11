import { ApiProperty } from "@nestjs/swagger";
import { commerceSkus, type PaymentChannel } from "@lumio/shared";
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from "class-validator";

const CHANNELS = ["apple_iap", "wechat_pay", "alipay"] as const;
const SKU_IDS = commerceSkus.map((sku) => sku.skuId) as [string, ...string[]];
const ORDER_STATUSES = [
  "pending",
  "paid",
  "fulfilled",
  "cancelled",
  "refunding",
  "refunded",
  "failed",
] as const;

export class CreateOrderDto {
  @ApiProperty({ type: String, enum: SKU_IDS, example: "diamonds_30" })
  @IsString()
  @IsIn(SKU_IDS)
  skuId!: string;

  @ApiProperty({ type: String, enum: CHANNELS, example: "apple_iap" })
  @IsIn(CHANNELS)
  channel!: PaymentChannel;
}

export class ConfirmAppleDto {
  @ApiProperty({ type: String })
  @IsString()
  @Length(1, 128)
  orderId!: string;

  @ApiProperty({ type: String, description: "App Store transactionId" })
  @IsString()
  @Length(1, 128)
  @Matches(/^\d{1,128}$/)
  transactionId!: string;
}

export class RecoverAppleDto {
  @ApiProperty({ type: String, format: "uuid" })
  @IsUUID("4")
  appAccountToken!: string;

  @ApiProperty({ type: String, description: "App Store transactionId" })
  @IsString()
  @Matches(/^\d{1,128}$/)
  transactionId!: string;
}

export class ChannelStatusDto {
  @ApiProperty({ type: String, enum: CHANNELS })
  channel!: PaymentChannel;

  @ApiProperty({ type: Boolean })
  ready!: boolean;

  @ApiProperty({ type: [String] })
  missing!: string[];
}

export class KeyStatusDto {
  @ApiProperty({ type: Boolean })
  ready!: boolean;

  @ApiProperty({ type: [String] })
  missing!: string[];
}

export class CommerceStatusDto {
  @ApiProperty({ type: [ChannelStatusDto] })
  channels!: ChannelStatusDto[];

  @ApiProperty({ type: KeyStatusDto })
  storage!: KeyStatusDto;

  @ApiProperty({ type: KeyStatusDto })
  sms!: KeyStatusDto;

  @ApiProperty({
    type: "object",
    additionalProperties: false,
  })
  oauth!: {
    apple: KeyStatusDto;
    wechat: KeyStatusDto;
    qq: KeyStatusDto;
  };

  @ApiProperty({ type: Boolean })
  devGrant!: boolean;
}

export class OrderViewDto {
  @ApiProperty({ type: String })
  orderId!: string;

  @ApiProperty({ type: String })
  skuId!: string;

  @ApiProperty({ type: Number })
  amountCny!: number;

  @ApiProperty({ type: String, enum: CHANNELS })
  channel!: PaymentChannel;

  @ApiProperty({ type: String, enum: ORDER_STATUSES })
  status!: (typeof ORDER_STATUSES)[number];

  @ApiProperty({ type: String, nullable: true })
  appleProductId!: string | null;

  @ApiProperty({
    type: String,
    format: "uuid",
    nullable: true,
    description: "服务端购买绑定；StoreKit 下单必须原样传入 appAccountToken",
  })
  appAccountToken!: string | null;
}

export class EntitlementDownloadDto {
  @ApiProperty({ type: String })
  entitlementId!: string;

  @ApiProperty({ type: String, format: "uri" })
  url!: string;

  @ApiProperty({ type: String, format: "date-time" })
  expiresAt!: string;
}

export class AlipayOrderDto {
  @ApiProperty({ type: String, enum: SKU_IDS })
  @IsIn(SKU_IDS)
  skuId!: string;

  @ApiProperty({
    type: String,
    format: "uuid",
    description: "一次用户购买意图的 UUIDv4；重试必须复用",
  })
  @IsUUID("4")
  requestId!: string;
}

export class OrderIdDto {
  @ApiProperty({ type: String })
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/)
  orderId!: string;
}

export class OrderCursorDto {
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/)
  cursor?: string;
}

export class AlipayPreparedDto {
  @ApiProperty({ type: OrderViewDto })
  order!: OrderViewDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "过期或完成订单不再返回支付串",
  })
  orderString!: string | null;

  @ApiProperty({ type: String, format: "date-time" })
  expiresAt!: string;

  @ApiProperty({ type: String, enum: ["production", "sandbox"] })
  environment!: "production" | "sandbox";
}

export class AlipayPendingDto {
  @ApiProperty({ type: [OrderViewDto] })
  items!: OrderViewDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
