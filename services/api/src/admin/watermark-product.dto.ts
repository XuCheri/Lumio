import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { WatermarkReviewViewDto } from "../watermark/watermark-review.dto";
export class CreateWatermarkProductDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() id!: string;
  @ApiProperty({ format: "uuid" }) @IsUUID() reviewId!: string;
}
class ProductMutationDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
}
export class UpdateWatermarkProductDto extends ProductMutationDto {
  @ApiProperty({ minLength: 1, maxLength: 80 })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title!: string;
  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description!: string;
  @ApiProperty({ enum: ["draft", "archived"] })
  @IsIn(["draft", "archived"])
  status!: "draft" | "archived";
}
export class AddWatermarkProductVersionDto extends ProductMutationDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() reviewId!: string;
}
export class WatermarkProductQueryDto {
  @ApiPropertyOptional({
    type: Number,
    default: 1,
    minimum: 1,
    maximum: 100000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;
  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ enum: ["draft", "archived"] })
  @IsOptional()
  @IsIn(["draft", "archived"])
  status?: "draft" | "archived";
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  draftId?: string;
}
class ProductAuthorDto {
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
  @ApiProperty() active!: boolean;
}
export class WatermarkProductSummaryDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) draftId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: ["draft", "archived"] }) status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ type: ProductAuthorDto }) author!: ProductAuthorDto;
  @ApiProperty() versionCount!: number;
  @ApiProperty({ format: "uuid" }) latestVersionId!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
}
export class WatermarkProductVersionSummaryDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: "uuid" }) reviewId!: string;
  @ApiProperty({ format: "uuid" }) sourceRevisionId!: string;
  @ApiProperty() draftRevision!: number;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
}
export class WatermarkProductViewDto extends WatermarkProductSummaryDto {
  @ApiProperty({ type: [WatermarkProductVersionSummaryDto] })
  versions!: WatermarkProductVersionSummaryDto[];
  @ApiProperty({ type: [String] }) preparationIssues!: string[];
}
export class WatermarkProductVersionViewDto extends WatermarkProductVersionSummaryDto {
  @ApiProperty({ type: WatermarkReviewViewDto })
  review!: WatermarkReviewViewDto;
}
export class WatermarkProductPageDto {
  @ApiProperty({ type: [WatermarkProductSummaryDto] })
  items!: WatermarkProductSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
