import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateIf,
} from "class-validator";
import { OmitType, PickType } from "@nestjs/swagger";
import { SupplyQueryDto, UpdateArtistDto } from "./supply.dto";

export class AttributionQueryDto extends OmitType(SupplyQueryDto, [
  "status",
] as const) {
  @ApiPropertyOptional({ enum: ["yes"] })
  @IsOptional()
  @IsIn(["yes"])
  unmapped?: "yes";
}
export class SetProductArtistsDto extends PickType(UpdateArtistDto, [
  "revision",
] as const) {
  @ApiProperty({ type: [String], maxItems: 20, uniqueItems: true })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  artistIds!: string[];
}
export class SetPoolMerchantDto extends PickType(UpdateArtistDto, [
  "revision",
] as const) {
  @ApiProperty({ type: String, nullable: true, format: "uuid" })
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  merchantId!: string | null;
}
import {
  ArtistCreditDto,
  CatalogMerchantDto,
} from "../catalog/attribution.dto";
export class AttributionRecordDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ type: [ArtistCreditDto] }) artists!: ArtistCreditDto[];
  @ApiProperty({ type: CatalogMerchantDto, nullable: true })
  merchant!: CatalogMerchantDto | null;
  @ApiProperty({ type: String, nullable: true }) legacyLabel!: string | null;
}
export class AttributionPageDto {
  @ApiProperty({ type: [AttributionRecordDto] }) items!: AttributionRecordDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
