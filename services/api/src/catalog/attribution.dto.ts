import { ApiProperty } from "@nestjs/swagger";
export class ArtistCreditDto {
  @ApiProperty() id!: string;
  @ApiProperty() displayName!: string;
}
export class CatalogMerchantDto extends ArtistCreditDto {
  @ApiProperty({ enum: ["self_operated", "third_party"] }) kind!:
    | "self_operated"
    | "third_party";
}
