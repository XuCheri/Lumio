import { Transform, Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  HOME_AD_IMAGE_MAX_BYTES,
  HOME_AD_IMAGE_MAX_EDGE,
  HomeAdPlacement,
  HomeAdStatus,
  HomeAdTarget,
} from "@lumio/shared";
const imageUuidPattern =
  "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const adUuidPattern =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const imageUrlDescription =
  "公开 HTTPS 图片地址，或本广告上传接口返回的 /api/catalog/home-ads/{adId}/images/{imageId}；adId 保留广告编号原有大小写，imageId 须为小写 UUID；不接受查询参数、片段或其他相对路径";
const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
export class HomeAdFieldsDto {
  @ApiProperty({ minLength: 1, maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  title!: string;
  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  subtitle!: string;
  @ApiProperty({
    format: "uri-reference",
    maxLength: 2048,
    description: imageUrlDescription,
  })
  @Transform(trim)
  @IsString()
  @MaxLength(2048)
  imageUrl!: string;
  @ApiProperty({ enum: HomeAdPlacement.options })
  @IsIn(HomeAdPlacement.options)
  placement!: HomeAdPlacement;
  @ApiProperty({ minimum: 0, maximum: 10000 })
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder!: number;
  @ApiProperty({ enum: HomeAdTarget.options })
  @IsIn(HomeAdTarget.options)
  targetKind!: HomeAdTarget;
  @ApiProperty({ type: String, nullable: true, maxLength: 128 })
  @ValidateIf((o) => o.targetId !== null)
  @Transform(trim)
  @IsString()
  @Length(1, 128)
  targetId!: string | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  @ValidateIf((o) => o.startsAt !== null)
  @IsISO8601()
  startsAt!: string | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  @ValidateIf((o) => o.endsAt !== null)
  @IsISO8601()
  endsAt!: string | null;
}
export class CreateHomeAdDto extends HomeAdFieldsDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() id!: string;
}
export class UpdateHomeAdDto extends HomeAdFieldsDto {
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
  @ApiProperty({ enum: HomeAdStatus.options })
  @IsIn(HomeAdStatus.options)
  status!: HomeAdStatus;
}
export class HomeAdQueryDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ enum: HomeAdPlacement.options })
  @IsOptional()
  @IsIn(HomeAdPlacement.options)
  placement?: HomeAdPlacement;
  @ApiPropertyOptional({ enum: HomeAdStatus.options })
  @IsOptional()
  @IsIn(HomeAdStatus.options)
  status?: HomeAdStatus;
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
export class HomeAdTargetsQueryDto {
  @ApiProperty({ enum: ["pool", "artist", "merchant"] })
  @IsIn(["pool", "artist", "merchant"])
  kind!: "pool" | "artist" | "merchant";
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;
}
export class HomeAdTargetOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ format: "uri" }) imageUrl!: string;
}
export class PublicHomeAdDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() subtitle!: string;
  @ApiProperty({
    format: "uri-reference",
    maxLength: 2048,
    description: imageUrlDescription,
  })
  imageUrl!: string;
  @ApiProperty({ enum: HomeAdPlacement.options }) placement!: HomeAdPlacement;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ enum: HomeAdTarget.options }) targetKind!: HomeAdTarget;
  @ApiProperty({ type: String, nullable: true }) targetId!: string | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) endsAt!:
    | string
    | null;
}
export class PublicHomeAdsDto {
  @ApiProperty({ type: [PublicHomeAdDto] }) items!: PublicHomeAdDto[];
  @ApiProperty({ format: "date-time" }) serverTime!: string;
}
export class HomeAdViewDto extends HomeAdFieldsDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: HomeAdStatus.options }) status!: HomeAdStatus;
  @ApiProperty() revision!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
  @ApiProperty({
    enum: [
      "draft",
      "archived",
      "scheduled",
      "expired",
      "unavailable",
      "visible",
    ],
  })
  visibility!: string;
  @ApiProperty({ type: String, nullable: true }) targetLabel!: string | null;
}
export class HomeAdPageDto {
  @ApiProperty({ type: [HomeAdViewDto] }) items!: HomeAdViewDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class UploadHomeAdImageDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  requestId!: string;
}
export class HomeAdImageViewDto {
  @ApiProperty({ format: "uuid", pattern: `^${imageUuidPattern}$` })
  id!: string;
  @ApiProperty({
    format: "uuid",
    pattern: `^${adUuidPattern}$`,
    description: "区分大小写，保持广告原有编号",
  })
  adId!: string;
  @ApiProperty({ enum: ["ready"] }) status!: string;
  @ApiProperty({
    format: "uri-reference",
    pattern: `^/api/catalog/home-ads/${adUuidPattern}/images/${imageUuidPattern}$`,
    description: "与 adId、id 一致；仅当前引用此图片且可见的广告允许匿名读取",
  })
  imageUrl!: string;
  @ApiProperty({
    format: "uri-reference",
    pattern: `^/api/admin/home-ads/${adUuidPattern}/images/${imageUuidPattern}$`,
    description: "与 adId、id 一致；需要后台 owner 或 viewer 会话",
  })
  previewUrl!: string;
  @ApiProperty({ type: "integer", minimum: 1, maximum: HOME_AD_IMAGE_MAX_EDGE })
  width!: number;
  @ApiProperty({ type: "integer", minimum: 1, maximum: HOME_AD_IMAGE_MAX_EDGE })
  height!: number;
  @ApiProperty({
    type: "integer",
    minimum: 1,
    maximum: HOME_AD_IMAGE_MAX_BYTES,
  })
  bytes!: number;
  @ApiProperty({ enum: ["image/webp"] }) mime!: string;
}
