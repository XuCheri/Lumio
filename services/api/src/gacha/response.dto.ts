import { ApiPropertyOptional as AttributionProperty } from "@nestjs/swagger";
import {
  ArtistCreditDto,
  CatalogMerchantDto,
} from "../catalog/attribution.dto";
import { ApiProperty } from "@nestjs/swagger";

import { DRAW_MODES, type DrawModeValue } from "./dto";

export class DrawResultItemDto {
  @AttributionProperty({ type: [ArtistCreditDto] }) artists?: ArtistCreditDto[];
  @ApiProperty({ type: Number, example: 0, minimum: 0 })
  position!: number;

  @ApiProperty({ type: String, example: "pool-tidelight-item-1" })
  itemId!: string;

  @ApiProperty({ type: String, example: "潮汐来信" })
  name!: string;

  @ApiProperty({ type: String, enum: ["normal", "rare", "hidden"] })
  rarity!: "normal" | "rare" | "hidden";

  @ApiProperty({ type: String, example: "https://cdn.example.com/item.jpg" })
  thumbUrl!: string;

  @ApiProperty({ type: Boolean, example: false })
  duplicate!: boolean;
}

export class DrawRecordDto {
  @AttributionProperty({ type: CatalogMerchantDto, nullable: true })
  merchant?: CatalogMerchantDto | null;
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  poolId!: string;

  @ApiProperty({ type: String })
  poolVersionId!: string;

  @ApiProperty({ type: String })
  userId!: string;

  @ApiProperty({ type: String, enum: DRAW_MODES })
  mode!: DrawModeValue;

  @ApiProperty({ type: Number, minimum: 1 })
  quantity!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  chargedDiamonds!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  chargedTickets!: number;

  @ApiProperty({ type: [DrawResultItemDto] })
  results!: DrawResultItemDto[];

  @ApiProperty({ type: String })
  probabilitySnapshotHash!: string;

  @ApiProperty({ type: String })
  seedDigest!: string;

  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: string;
}

export class DrawWalletDto {
  @ApiProperty({ type: String })
  userId!: string;

  @ApiProperty({ type: Number, minimum: 0 })
  diamonds!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  gachaTickets!: number;

  @ApiProperty({ type: Number, minimum: 0, example: 0 })
  balanceCny!: number;
}

export class DrawProgressDto {
  @ApiProperty({ type: String })
  poolId!: string;

  @ApiProperty({ type: String })
  poolVersionId!: string;

  @ApiProperty({ type: Number, minimum: 0 })
  collectedCount!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  pity!: number;
}

export class DrawResponseDto {
  @ApiProperty({ type: DrawRecordDto })
  draw!: DrawRecordDto;

  @ApiProperty({ type: DrawWalletDto })
  wallet!: DrawWalletDto;

  @ApiProperty({ type: DrawProgressDto })
  progress!: DrawProgressDto;

  @ApiProperty({
    type: "object",
    additionalProperties: { type: "integer", minimum: 0 },
    example: { "pool-tidelight-item-1": 29 },
  })
  remainingStock!: Record<string, number>;
}

export class DrawHistoryPageDto {
  @ApiProperty({ type: [DrawRecordDto] })
  items!: DrawRecordDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
