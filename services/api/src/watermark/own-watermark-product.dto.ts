import { ApiProperty, OmitType } from "@nestjs/swagger";
import {
  WatermarkProductQueryDto,
  WatermarkProductSummaryDto,
  WatermarkProductVersionSummaryDto,
} from "../admin/watermark-product.dto";
import { CreateRenderDto } from "./watermark-render.dto";

export class OwnWatermarkProductQueryDto extends OmitType(
  WatermarkProductQueryDto,
  ["draftId"] as const,
) {}
export class OwnWatermarkProductVersionQueryDto extends OmitType(
  OwnWatermarkProductQueryDto,
  ["q", "status"] as const,
) {}
export class CreateOwnWatermarkProductRenderDto extends OmitType(
  CreateRenderDto,
  ["draftId", "draftRevision"] as const,
) {}
export class OwnWatermarkProductSummaryDto extends WatermarkProductSummaryDto {
  @ApiProperty() canRender!: boolean;
  @ApiProperty({ type: String, nullable: true }) unavailableReason!:
    | string
    | null;
}
export class OwnWatermarkProductViewDto extends OwnWatermarkProductSummaryDto {
  @ApiProperty({
    type: [WatermarkProductVersionSummaryDto],
    maxItems: 20,
    description: "最新20个版本，完整历史通过版本分页读取",
  })
  versions!: WatermarkProductVersionSummaryDto[];
}
export class OwnWatermarkProductPageDto {
  @ApiProperty({ type: [OwnWatermarkProductSummaryDto] })
  items!: OwnWatermarkProductSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
export class OwnWatermarkProductInputDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ["text", "color", "logoImage"] }) kind!: string;
  @ApiProperty() label!: string;
  @ApiProperty() required!: boolean;
  @ApiProperty() hasDefault!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "仅文字/颜色默认值；默认图片不向客户端暴露素材引用",
  })
  defaultValue!: string | null;
}
export class OwnWatermarkProductVersionViewDto extends WatermarkProductVersionSummaryDto {
  @ApiProperty({ format: "uuid" }) productId!: string;
  @ApiProperty({ format: "uuid" }) draftId!: string;
  @ApiProperty({ enum: ["draft", "archived"] }) productStatus!: string;
  @ApiProperty() canRender!: boolean;
  @ApiProperty({ type: String, nullable: true }) unavailableReason!:
    | string
    | null;
  @ApiProperty({ type: [OwnWatermarkProductInputDto], maxItems: 119 })
  slots!: OwnWatermarkProductInputDto[];
}
export class OwnWatermarkProductVersionPageDto {
  @ApiProperty({ type: [WatermarkProductVersionSummaryDto] })
  items!: WatermarkProductVersionSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
