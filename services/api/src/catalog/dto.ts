import { ApiPropertyOptional as AttributionProperty } from "@nestjs/swagger";
import {
  ArtistCreditDto,
  CatalogMerchantDto,
} from "../catalog/attribution.dto";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

const CREATOR_MODELS = ["direct_signed", "user_onboarded"] as const;
const POOL_TIERS = ["standard", "limited", "daily_free"] as const;
const CURRENCIES = ["diamond", "gacha_ticket", "cny"] as const;
const POOL_STATUSES = ["live", "ending_soon"] as const;
const RARITIES = ["normal", "rare", "hidden"] as const;
const FILE_VARIANTS = [
  "preview",
  "watermarked_preview",
  "original_master",
  "traced_original",
  "psd_package",
  "live2d_package",
  "license",
] as const;
const PRODUCT_CATEGORIES = [
  "avatar",
  "wallpaper",
  "illustration",
  "couple",
  "bestie",
  "watermark",
  "watermark_flow",
  "psd",
  "live2d",
  "bundle",
] as const;
const DELIVERY_TYPES = [
  "image",
  "watermark_pack",
  "watermark_flow",
  "psd_package",
  "live2d_package",
  "bundle",
] as const;

export class CatalogCreatorDto {
  @ApiProperty({ type: String, example: "creator-zhihai" })
  id!: string;

  @ApiProperty({ type: String, example: "织海 ZHIHAI" })
  displayName!: string;

  @ApiPropertyOptional({ type: String, format: "uri" })
  avatarUrl?: string;

  @ApiProperty({ type: String, example: "潮声馆" })
  shopName!: string;

  @ApiProperty({ type: String, enum: CREATOR_MODELS })
  model!: (typeof CREATOR_MODELS)[number];

  @ApiProperty({ type: Boolean })
  verified!: boolean;

  @ApiProperty({ type: Number, minimum: 0 })
  followerCount!: number;

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 5 })
  rating?: number;
}

export class CatalogItemDto {
  @AttributionProperty({ type: [ArtistCreditDto] }) artists?: ArtistCreditDto[];
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  productId!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, enum: RARITIES })
  rarity!: (typeof RARITIES)[number];

  @ApiProperty({
    type: Number,
    minimum: 0,
    maximum: 1,
    description: "按当前在库条目的正权重实时归一化；售罄为 0",
  })
  rate!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  totalStock!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  remainingStock!: number;

  @ApiProperty({ type: String, format: "uri" })
  thumbUrl!: string;
}

export class CatalogPoolVersionDto {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  poolId!: string;

  @ApiProperty({ type: Number, minimum: 1 })
  version!: number;

  @ApiProperty({ type: String, format: "date-time" })
  publishedAt!: string;

  @ApiProperty({ type: CatalogItemDto, isArray: true })
  items!: CatalogItemDto[];

  @ApiPropertyOptional({ type: Number, minimum: 1 })
  pityEvery?: number;

  @ApiProperty({ type: String })
  duplicatePolicy!: string;
}

export class CatalogPoolDto {
  @ApiProperty({ type: [String], description: "后台发布时保存的真实题材标签" })
  themes!: string[];
  @AttributionProperty({ type: CatalogMerchantDto, nullable: true })
  merchant?: CatalogMerchantDto | null;
  @AttributionProperty({ type: [ArtistCreditDto] }) artists?: ArtistCreditDto[];
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String, enum: POOL_TIERS })
  tier!: (typeof POOL_TIERS)[number];

  @ApiProperty({ type: String })
  shopName!: string;

  @ApiProperty({ type: String })
  creatorId!: string;

  @ApiProperty({ type: String, format: "uri" })
  coverUrl!: string;

  @ApiProperty({
    type: "object",
    properties: {
      amount: { type: "number", minimum: 0 },
      currency: { type: "string", enum: CURRENCIES },
    },
    required: ["amount", "currency"],
  })
  unitPrice!: {
    amount: number;
    currency: (typeof CURRENCIES)[number];
  };

  @ApiProperty({ type: String, enum: POOL_STATUSES })
  status!: (typeof POOL_STATUSES)[number];

  @ApiPropertyOptional({ type: String, format: "date-time" })
  endsAt?: string;

  @ApiProperty({ type: Number, minimum: 0 })
  collectedCount!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  collectionTotal!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  favoriteCount!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  soldCount!: number;

  @ApiProperty({ type: Boolean })
  boundOnly!: boolean;

  @ApiProperty({ type: CatalogPoolVersionDto })
  currentVersion!: CatalogPoolVersionDto;
}

export class CatalogVariantDto {
  @ApiProperty({ type: String, enum: FILE_VARIANTS })
  kind!: (typeof FILE_VARIANTS)[number];

  @ApiProperty({ type: String })
  storageKey!: string;

  @ApiProperty({ type: String })
  mime!: string;

  @ApiProperty({ type: Number, minimum: 0 })
  bytes!: number;

  @ApiPropertyOptional({ type: Number, minimum: 1 })
  width?: number;

  @ApiPropertyOptional({ type: Number, minimum: 1 })
  height?: number;

  @ApiPropertyOptional({ type: String })
  sha256?: string;
}

export class CatalogProductDto {
  @AttributionProperty({ type: [ArtistCreditDto] }) artists?: ArtistCreditDto[];
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String, enum: PRODUCT_CATEGORIES })
  category!: (typeof PRODUCT_CATEGORIES)[number];

  @ApiProperty({ type: String, enum: DELIVERY_TYPES })
  deliveryType!: (typeof DELIVERY_TYPES)[number];

  @ApiProperty({ type: String, example: "live" })
  status!: "live";

  @ApiProperty({ type: String })
  creatorId!: string;

  @ApiProperty({ type: String })
  creatorName!: string;

  @ApiProperty({ type: String, format: "uri" })
  coverUrl!: string;

  @ApiProperty({ type: Number, minimum: 0 })
  priceCny!: number;

  @ApiProperty({ type: Boolean })
  commercialAllowed!: boolean;

  @ApiProperty({ type: Boolean })
  resharePaid!: boolean;

  @ApiProperty({ type: String, isArray: true })
  tags!: string[];

  @ApiProperty({ type: CatalogVariantDto, isArray: true })
  variants!: CatalogVariantDto[];
}

export class CatalogCategoryDto {
  @ApiProperty({ type: String, enum: PRODUCT_CATEGORIES })
  category!: (typeof PRODUCT_CATEGORIES)[number];

  @ApiProperty({ type: String, example: "头像" })
  label!: string;
}

export class CatalogHomeDto {
  @AttributionProperty({ type: [ArtistCreditDto] })
  freshArtists?: ArtistCreditDto[];
  @ApiProperty({ type: String })
  dailyFreePoolId!: string;

  @ApiProperty({ type: CatalogPoolDto, isArray: true })
  featuredPools!: CatalogPoolDto[];

  @ApiProperty({ type: CatalogCategoryDto, isArray: true })
  categories!: CatalogCategoryDto[];

  @ApiProperty({ type: CatalogProductDto, isArray: true })
  directPicks!: CatalogProductDto[];

  @ApiProperty({ type: CatalogCreatorDto, isArray: true })
  freshCreators!: CatalogCreatorDto[];
}
