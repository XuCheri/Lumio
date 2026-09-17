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
} from "class-validator";
import {
  type WatermarkRecipe,
  type WatermarkReviewStatus,
} from "@lumio/shared";

export class SubmitWatermarkReviewDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() id!: string;
  @ApiProperty({ format: "uuid" }) @IsUUID() draftId!: string;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  draftRevision!: number;
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  description!: string;
}
export class WithdrawWatermarkReviewDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
}
export class DecideWatermarkReviewDto extends WithdrawWatermarkReviewDto {
  @ApiProperty({ enum: ["approved", "rejected"] })
  @IsIn(["approved", "rejected"])
  outcome!: "approved" | "rejected";
  @ApiProperty({
    maxLength: 500,
    description: "退回必须填写原因；通过仅表示内容通过，不产生销售或购买权益",
  })
  @IsString()
  @MaxLength(500)
  reason!: string;
}
export class WatermarkReviewQueryDto {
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
  @ApiPropertyOptional({
    enum: ["pending", "approved", "rejected", "withdrawn"],
  })
  @IsOptional()
  @IsIn(["pending", "approved", "rejected", "withdrawn"])
  status?: WatermarkReviewStatus;
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  draftId?: string;
}
class ReviewAuthorDto {
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
  @ApiProperty() active!: boolean;
}
export class WatermarkReviewSummaryDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) draftId!: string;
  @ApiProperty({ format: "uuid" }) sourceRevisionId!: string;
  @ApiProperty() draftRevision!: number;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: ["pending", "approved", "rejected", "withdrawn"] })
  status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: ReviewAuthorDto }) author!: ReviewAuthorDto;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  decidedAt!: string | null;
}
export class WatermarkReviewViewDto extends WatermarkReviewSummaryDto {
  @ApiProperty({
    type: Object,
    description:
      "提交时的固定 WatermarkRecipe，素材读取只允许此版本实际引用的图片",
  })
  recipe!: WatermarkRecipe;
}
export class WatermarkReviewPageDto {
  @ApiProperty({ type: [WatermarkReviewSummaryDto] })
  items!: WatermarkReviewSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
