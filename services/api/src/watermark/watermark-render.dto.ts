import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from "class-validator";
import { RenderErrorCode, RenderStatus } from "@lumio/shared";

export class CreateRenderDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() id!: string;
  @ApiProperty({ format: "uuid" }) @IsUUID() draftId!: string;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  draftRevision!: number;
  @ApiProperty({ format: "uuid" }) @IsUUID() inputMaterialId!: string;
  @ApiPropertyOptional({
    type: Object,
    description:
      "仅声明的文字／颜色／LOGO 槽位。图片只接受当前账号的 wm-asset:UUID；底图由 inputMaterialId 指定。",
  })
  @IsOptional()
  @IsObject()
  slotValues?: Record<string, string>;
}
export class ChangeRenderDto {
  @ApiProperty({ format: "uuid" }) @IsUUID() requestId!: string;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
}
export class RenderQueryDto {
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
  @ApiPropertyOptional({ enum: RenderStatus.options })
  @IsOptional()
  @IsIn(RenderStatus.options)
  status?: RenderStatus;
}
class RenderAuthorDto {
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
  @ApiProperty() active!: boolean;
}
export class RenderSourceProductDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) versionId!: string;
  @ApiProperty() version!: number;
  @ApiProperty() title!: string;
}
export class RenderSummaryDto {
  @ApiProperty({ type: RenderSourceProductDto, nullable: true })
  sourceProduct!: RenderSourceProductDto | null;
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) draftId!: string;
  @ApiProperty() draftRevision!: number;
  @ApiProperty() title!: string;
  @ApiProperty({ type: RenderAuthorDto }) author!: RenderAuthorDto;
  @ApiProperty({ enum: RenderStatus.options }) status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() attempts!: number;
  @ApiProperty() retries!: number;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
  @ApiProperty({ type: Number, nullable: true }) resultBytes!: number | null;
  @ApiProperty({ enum: ["", ...RenderErrorCode.options] }) errorCode!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  completedAt!: string | null;
}
export class RenderPageDto {
  @ApiProperty({ type: [RenderSummaryDto] }) items!: RenderSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
export class ClaimRenderDto {
  @IsUUID() workerId!: string;
}
export class FailRenderDto {
  @IsString() @IsIn(RenderErrorCode.options) code!: RenderErrorCode;
}
