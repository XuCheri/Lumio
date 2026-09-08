import { ApiPropertyOptional as AttributionProperty } from "@nestjs/swagger";
import {
  ArtistCreditDto,
  CatalogMerchantDto,
} from "../catalog/attribution.dto";
import { ApiProperty } from "@nestjs/swagger";

const RARITIES = ["normal", "rare", "hidden"] as const;

export class OwnedItemDto {
  @AttributionProperty({ type: [ArtistCreditDto] }) artists?: ArtistCreditDto[];
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  productId!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, enum: RARITIES })
  rarity!: (typeof RARITIES)[number];

  @ApiProperty({ type: Number, minimum: 0, maximum: 1 })
  rate!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  totalStock!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  remainingStock!: number;

  @ApiProperty({ type: String, format: "uri" })
  thumbUrl!: string;
}

export class OwnedAssetDto {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  itemId!: string;

  @ApiProperty({ type: Number, minimum: 1 })
  count!: number;

  @ApiProperty({ type: String, format: "date-time" })
  acquiredAt!: string;

  @ApiProperty({ type: OwnedItemDto })
  item!: OwnedItemDto;
}

const DELIVERY_TYPES = [
  "image",
  "watermark_pack",
  "watermark_flow",
  "psd_package",
  "live2d_package",
  "bundle",
] as const;

const ENTITLEMENT_STATUSES = [
  "verified",
  "downloadable",
  "downloaded",
  "expired",
] as const;

const ENTITLEMENT_KINDS = [
  "perpetual_unlimited",
  "credit_pack",
  "membership_included",
] as const;

export class EntitlementDto {
  @AttributionProperty({ type: CatalogMerchantDto, nullable: true })
  merchant?: CatalogMerchantDto | null;
  @AttributionProperty({ type: [ArtistCreditDto] }) artists?: ArtistCreditDto[];
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  userId!: string;

  @ApiProperty({ type: String })
  productId!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String, enum: DELIVERY_TYPES })
  deliveryType!: (typeof DELIVERY_TYPES)[number];

  @ApiProperty({ type: String })
  license!: string;

  @ApiProperty({ type: String })
  thumbUrl!: string;

  @ApiProperty({ type: String, enum: ENTITLEMENT_STATUSES })
  status!: (typeof ENTITLEMENT_STATUSES)[number];

  @ApiProperty({ type: String })
  traceId!: string;

  @ApiProperty({ type: String, required: false })
  sha256?: string;

  @ApiProperty({ type: String, enum: ENTITLEMENT_KINDS })
  kind!: (typeof ENTITLEMENT_KINDS)[number];

  @ApiProperty({ type: Number, required: false })
  remainingUses?: number;

  @ApiProperty({ type: String, format: "date-time", required: false })
  expiresAt?: string;

  @ApiProperty({ type: String, format: "date-time" })
  acquiredAt!: string;
}
