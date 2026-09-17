import { Type } from "class-transformer";
import { IsBoolean, IsIn, IsInt, Max, Min } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  PoolCollectionKind,
  type PoolCollectionState,
  type PoolCollectionPage,
} from "@lumio/shared";

export class PoolCollectionQueryDto {
  @ApiProperty({ enum: PoolCollectionKind.options })
  @IsIn(PoolCollectionKind.options)
  kind!: PoolCollectionKind;
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 100000,
    default: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 50, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
}

export class SetPoolFavoriteDto {
  @ApiProperty({ type: Boolean })
  @IsBoolean()
  favorite!: boolean;
}

export class PoolCollectionStateDto implements PoolCollectionState {
  @ApiProperty({ minLength: 1, maxLength: 200 }) poolId!: string;
  @ApiProperty() favorite!: boolean;
  @ApiProperty({ type: String, format: "date-time", nullable: true })
  viewedAt!: string | null;
}

export class PoolCollectionEntryDto {
  @ApiProperty({ minLength: 1, maxLength: 200 }) poolId!: string;
  @ApiProperty({ format: "date-time" }) recordedAt!: string;
}

export class PoolCollectionPageDto implements PoolCollectionPage {
  @ApiProperty({ type: [PoolCollectionEntryDto] })
  items!: PoolCollectionEntryDto[];
  @ApiProperty({ minimum: 0, type: Number }) total!: number;
  @ApiProperty({ minimum: 1, type: Number }) page!: number;
  @ApiProperty({ minimum: 1, maximum: 50, type: Number }) pageSize!: number;
}
