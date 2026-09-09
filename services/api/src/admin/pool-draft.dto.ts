import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import type { PoolDraftConfig } from "@lumio/shared";

class PoolDraftItemDto {
  @ApiProperty({ maxLength: 100 }) productId!: string;
  @ApiProperty({ enum: ["normal", "rare", "hidden"] }) rarity!: string;
  @ApiProperty({ minimum: 1, maximum: 1000000 }) stock!: number;
  @ApiProperty({
    minimum: 1,
    maximum: 10000,
    description:
      "初始权重，10000 表示 100%；保存草稿可不足合计，准备检查会提示",
  })
  weightBps!: number;
}
class PoolDraftConfigDto {
  @ApiProperty({ type: String, format: "uuid", nullable: true }) merchantId!:
    | string
    | null;
  @ApiProperty({ enum: ["standard", "limited", "daily_free"] }) tier!: string;
  @ApiProperty({ enum: ["diamond", "gacha_ticket"] }) currency!: string;
  @ApiProperty({ type: Number, minimum: 0, maximum: 1000000, nullable: true })
  unitPriceAmount!: number | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  startsAt!: string | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) endsAt!:
    | string
    | null;
  @ApiProperty({ type: Number, minimum: 1, maximum: 1000000, nullable: true })
  pityEvery!: number | null;
  @ApiProperty({ type: [String], maxItems: 10 }) themes!: string[];
  @ApiProperty({ type: [PoolDraftItemDto], maxItems: 100 })
  items!: PoolDraftItemDto[];
  @ApiProperty({ maxLength: 2000 }) adminNotes!: string;
}
class PoolDraftFieldsDto {
  @ApiProperty({ minLength: 1, maxLength: 80 })
  @IsString()
  @MaxLength(80)
  title!: string;
  // 完整嵌套校验、去空白和 UTC 标准化由共享 Zod 契约执行。
  @ApiProperty({ type: PoolDraftConfigDto })
  @IsObject()
  config!: PoolDraftConfig;
}
export class CreatePoolDraftDto extends PoolDraftFieldsDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() id!: string;
}
export class UpdatePoolDraftDto extends PoolDraftFieldsDto {
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
  @ApiProperty({ enum: ["draft", "archived"] })
  @IsIn(["draft", "archived"])
  status!: "draft" | "archived";
}
export class PoolDraftQueryDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ enum: ["draft", "archived"] })
  @IsOptional()
  @IsIn(["draft", "archived"])
  status?: "draft" | "archived";
  @ApiPropertyOptional({
    type: Number,
    default: 1,
    minimum: 1,
    maximum: 1000000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}
class PoolDraftSummaryDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: ["draft", "archived"] }) status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() itemCount!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
}
class PoolDraftArtworkDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: [String] }) artistNames!: string[];
}
export class PoolDraftViewDto extends PoolDraftSummaryDto {
  @ApiProperty({ type: () => PoolPublicationDto, nullable: true })
  publication!: PoolPublicationDto | null;
  @ApiProperty({ type: PoolDraftConfigDto }) config!: PoolDraftConfigDto;
  @ApiProperty({ type: String, nullable: true }) merchantName!: string | null;
  @ApiProperty({ type: [PoolDraftArtworkDto] })
  artworks!: PoolDraftArtworkDto[];
  @ApiProperty({
    type: [String],
    description: "实时准备检查；没有缺项不代表已发布或已经审批",
  })
  preparationIssues!: string[];
}
export class PoolDraftPageDto {
  @ApiProperty({ type: [PoolDraftSummaryDto] }) items!: PoolDraftSummaryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
export class PublishPoolDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  draftRevision!: number;
  @ApiProperty({ minimum: 0, maximum: 2147483646 })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  poolRevision!: number;
}
export class SetPoolAvailabilityDto {
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  poolRevision!: number;
  @ApiProperty({ enum: ["live", "ended"] }) @IsIn(["live", "ended"]) status!:
    | "live"
    | "ended";
}
export class PoolPublicationDto {
  @ApiProperty() poolId!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ enum: ["live", "ended"] }) status!: string;
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  startsAt!: string | null;
  @ApiProperty({ type: String, nullable: true, format: "date-time" }) endsAt!:
    | string
    | null;
  @ApiProperty() versionId!: string;
  @ApiProperty() version!: number;
  @ApiProperty() draftRevision!: number;
  @ApiProperty({ format: "date-time" }) publishedAt!: string;
}
export class PoolPublicationHistoryDto {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty() title!: string;
  @ApiProperty() draftRevision!: number;
  @ApiProperty({ format: "date-time" }) publishedAt!: string;
  @ApiProperty() current!: boolean;
  @ApiProperty() unitPriceAmount!: number;
  @ApiProperty({ enum: ["diamond", "gacha_ticket"] }) currency!: string;
  @ApiProperty() totalStock!: number;
  @ApiProperty() remainingStock!: number;
}
