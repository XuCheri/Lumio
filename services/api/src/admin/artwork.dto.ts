import { Transform, Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ImageProductCategory, type ArtworkStatus } from "@lumio/shared";
import { ArtistCreditDto } from "../catalog/attribution.dto";

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
export class ArtworkFieldsDto {
  @ApiProperty({ minLength: 1, maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  title!: string;
  @ApiProperty({ enum: ImageProductCategory.options })
  @IsIn(ImageProductCategory.options)
  category!: "avatar" | "wallpaper" | "illustration" | "couple" | "bestie";
  @ApiProperty({ maxLength: 2000 })
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  adminNotes!: string;
}
export class CreateArtworkDto extends ArtworkFieldsDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() id!: string;
}
export class UpdateArtworkDto extends ArtworkFieldsDto {
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
  @ApiProperty({ enum: ["draft", "archived"] })
  @IsIn(["draft", "archived"])
  status!: "draft" | "archived";
}
export class ArtworkQueryDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ enum: ["legacy", "draft", "archived"] })
  @IsOptional()
  @IsIn(["legacy", "draft", "archived"])
  status?: ArtworkStatus;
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
export class ArtworkViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() category!: string;
  @ApiProperty() deliveryType!: string;
  @ApiProperty() adminNotes!: string;
  @ApiProperty({ enum: ["legacy", "draft", "archived"] }) status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() attributionRevision!: number;
  @ApiProperty({ type: ArtistCreditDto, isArray: true })
  artists!: ArtistCreditDto[];
  @ApiProperty() fileCount!: number;
  @ApiProperty() poolItemCount!: number;
  @ApiProperty() entitlementCount!: number;
  @ApiProperty() editable!: boolean;
  @ApiProperty({ type: String, nullable: true }) blockedReason!: string | null;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
}
export class ArtworkPageDto {
  @ApiProperty({ type: ArtworkViewDto, isArray: true })
  items!: ArtworkViewDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
