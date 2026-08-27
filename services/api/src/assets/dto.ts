import { ApiProperty } from "@nestjs/swagger";

const RARITIES = ["normal", "rare", "hidden"] as const;

export class OwnedItemDto {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  productId!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, enum: RARITIES })
  rarity!: (typeof RARITIES)[number];

  @ApiProperty({ type: Number, minimum: 0, maximum: 1 })
  rate!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  totalStock!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  remainingStock!: number;

  @ApiProperty({ type: String, format: "uri" })
  thumbUrl!: string;
}

export class OwnedAssetDto {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  itemId!: string;

  @ApiProperty({ type: Number, minimum: 1 })
  count!: number;

  @ApiProperty({ type: String, format: "date-time" })
  acquiredAt!: string;

  @ApiProperty({ type: OwnedItemDto })
  item!: OwnedItemDto;
}
