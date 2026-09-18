import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from "class-validator";
import {
  ArtistCreditDto,
  CatalogMerchantDto,
} from "../catalog/attribution.dto";
export class AssetLibraryPageQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
  @ApiPropertyOptional({ minLength: 1, maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  cursor?: string;
}
export class AssetLibraryQueryDto extends AssetLibraryPageQueryDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 80 })
  @IsOptional()
  @IsString()
  @Length(1, 80)
  q?: string;
  @ApiPropertyOptional({ enum: ["normal", "rare", "hidden"] })
  @IsOptional()
  @IsIn(["normal", "rare", "hidden"])
  rarity?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 40 })
  @IsOptional()
  @IsString()
  @Length(1, 40)
  theme?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 128 })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  merchantId?: string;
}
export class EmptyLibraryQueryDto {}
export class HistoricalAssetPoolDto {
  @ApiProperty() id!: string;
  @ApiProperty() versionId!: string;
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty({ type: [String] }) themes!: string[];
  @ApiProperty({ type: CatalogMerchantDto, nullable: true })
  merchant!: CatalogMerchantDto | null;
}
export class HistoricalAssetItemDto {
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    enum: ["normal", "rare", "hidden"],
  })
  rarity!: string | null;
  @ApiProperty({ type: [ArtistCreditDto] }) artists!: ArtistCreditDto[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: "仅历史发布的低清水印预览路径；不是母版或交付文件",
  })
  previewUrl!: string | null;
}
export class AssetLibraryItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty({ type: String, nullable: true }) productId!: string | null;
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({
    format: "date-time",
    description: "最近一次获得时间；列表使用不可变ID稳定分页，非此字段排序",
  })
  latestAcquiredAt!: string;
  @ApiProperty({ type: HistoricalAssetItemDto }) item!: HistoricalAssetItemDto;
  @ApiProperty({ type: HistoricalAssetPoolDto }) pool!: HistoricalAssetPoolDto;
  @ApiProperty() historyIncomplete!: boolean;
}
export class AssetLibraryStatsDto {
  @ApiProperty({ type: Number }) uniqueItems!: number;
  @ApiProperty({ type: Number }) totalCopies!: number;
  @ApiProperty({ type: Number }) duplicateCopies!: number;
  @ApiProperty({ type: Number }) entitlementCount!: number;
  @ApiProperty({ type: Number }) drawCount!: number;
}
export class AssetLibraryFiltersDto {
  @ApiProperty({ type: [String] }) themes!: string[];
  @ApiProperty({ type: [CatalogMerchantDto] }) merchants!: CatalogMerchantDto[];
}
export class AssetLibraryPageDto {
  @ApiProperty({ type: [AssetLibraryItemDto] }) items!: AssetLibraryItemDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
  @ApiProperty({ type: Number, description: "当前筛选条件匹配总量" })
  total!: number;
  @ApiProperty({
    type: AssetLibraryStatsDto,
    description: "全账号统计，不随本页筛选改变",
  })
  stats!: AssetLibraryStatsDto;
  @ApiProperty({
    type: AssetLibraryFiltersDto,
    description: "全账号已有历史快照的筛选选项",
  })
  filters!: AssetLibraryFiltersDto;
}
export class EntitlementLibrarySourceDto {
  @ApiProperty() drawId!: string;
  @ApiProperty() resultId!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty({ type: String, nullable: true }) assetId!: string | null;
  @ApiProperty({ type: HistoricalAssetPoolDto }) pool!: HistoricalAssetPoolDto;
}
export class EntitlementLibraryItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() deliveryType!: string;
  @ApiProperty() license!: string;
  @ApiProperty() status!: string;
  @ApiProperty() kind!: string;
  @ApiProperty({ type: Number, nullable: true }) remainingUses!: number | null;
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  expiresAt!: string | null;
  @ApiProperty({ format: "date-time" }) acquiredAt!: string;
  @ApiProperty({
    enum: ["valid", "expired", "exhausted", "invalid"],
    description: "仅保存的权限条件，不代表下载已就绪",
  })
  permissionState!: string;
  @ApiProperty({ type: String, nullable: true }) unavailableReason!:
    | string
    | null;
  @ApiProperty({ description: "保存的追踪编号，不证明图片已嵌入隐形水印" })
  traceId!: string;
  @ApiProperty({ type: [ArtistCreditDto] }) artists!: ArtistCreditDto[];
  @ApiProperty({ type: CatalogMerchantDto, nullable: true })
  merchant!: CatalogMerchantDto | null;
  @ApiProperty({ type: String, nullable: true }) previewUrl!: string | null;
  @ApiProperty({ enum: ["recorded", "unrecorded", "inconsistent"] })
  sourceState!: string;
  @ApiProperty({ type: EntitlementLibrarySourceDto, nullable: true })
  source!: EntitlementLibrarySourceDto | null;
}
export class EntitlementLibraryPageDto {
  @ApiProperty({ type: [EntitlementLibraryItemDto] })
  items!: EntitlementLibraryItemDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
  @ApiProperty({ type: Number }) total!: number;
}
export class AssetLibraryDetailDto {
  @ApiProperty({ type: AssetLibraryItemDto }) asset!: AssetLibraryItemDto;
  @ApiProperty({ type: EntitlementLibraryPageDto })
  entitlements!: EntitlementLibraryPageDto;
}
export class DrawLibraryResultDto extends HistoricalAssetItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: Number }) position!: number;
  @ApiProperty() itemId!: string;
  @ApiProperty() duplicate!: boolean;
  @ApiProperty({ type: String, nullable: true }) assetId!: string | null;
  @ApiProperty({ type: String, nullable: true }) entitlementId!: string | null;
}
export class DrawLibraryItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: HistoricalAssetPoolDto }) pool!: HistoricalAssetPoolDto;
  @ApiProperty({ enum: ["single", "five", "box"] }) mode!: string;
  @ApiProperty({ type: Number }) quantity!: number;
  @ApiProperty({ type: Number }) chargedDiamonds!: number;
  @ApiProperty({ type: Number }) chargedTickets!: number;
  @ApiProperty({ type: Number }) walletAfterDiamonds!: number;
  @ApiProperty({ type: Number }) walletAfterTickets!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ type: [DrawLibraryResultDto] })
  results!: DrawLibraryResultDto[];
}
export class DrawLibraryPageDto {
  @ApiProperty({ type: [DrawLibraryItemDto] }) items!: DrawLibraryItemDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
  @ApiProperty({ type: Number }) total!: number;
}
