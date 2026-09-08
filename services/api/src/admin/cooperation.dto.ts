import { ApiProperty, ApiPropertyOptional, PickType } from "@nestjs/swagger";
import { IsIn, IsInt, IsOptional, Max, Min } from "class-validator";
import {
  ArtistProfileDto,
  MerchantProfileDto,
  SupplyQueryDto,
} from "./supply.dto";

export class SetCooperationDto {
  @ApiProperty({ enum: ["linked", "unlinked"] })
  @IsIn(["linked", "unlinked"])
  status!: "linked" | "unlinked";
  @ApiProperty({
    minimum: 0,
    maximum: 2147483646,
    description: "未关联时为 0，否则使用读取到的版本",
  })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  revision!: number;
}
export class CooperationQueryDto extends PickType(SupplyQueryDto, [
  "q",
  "page",
  "pageSize",
] as const) {
  @ApiPropertyOptional({ enum: ["linked", "unlinked"] })
  @IsOptional()
  @IsIn(["linked", "unlinked"])
  status?: "linked" | "unlinked";
}
export class CooperationDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) merchantId!: string;
  @ApiProperty({ format: "uuid" }) artistId!: string;
  @ApiProperty({ enum: ["linked", "unlinked"] }) status!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
  @ApiProperty({ type: MerchantProfileDto }) merchant!: MerchantProfileDto;
  @ApiProperty({ type: ArtistProfileDto }) artist!: ArtistProfileDto;
}
export class CooperationLookupDto {
  @ApiProperty({ type: CooperationDto, nullable: true })
  relation!: CooperationDto | null;
}
export class CooperationPageDto {
  @ApiProperty({ type: CooperationDto, isArray: true })
  items!: CooperationDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
