import { Transform, Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
export class SupplyFieldsDto {
  @ApiProperty({ maxLength: 80, minLength: 1 })
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  displayName!: string;
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  bio!: string;
  @ApiProperty({ enum: ["active", "archived"] })
  @IsIn(["active", "archived"])
  status!: "active" | "archived";
}
export class CreateArtistDto extends SupplyFieldsDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  id!: string;
}
export class CreateMerchantDto extends CreateArtistDto {
  @ApiProperty({ enum: ["self_operated", "third_party"] })
  @IsIn(["self_operated", "third_party"])
  kind!: "self_operated" | "third_party";
}
export class UpdateArtistDto extends SupplyFieldsDto {
  @ApiProperty({ minimum: 1, maximum: 2147483646 })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  revision!: number;
}
export class UpdateMerchantDto extends UpdateArtistDto {
  @ApiProperty({ enum: ["self_operated", "third_party"] })
  @IsIn(["self_operated", "third_party"])
  kind!: "self_operated" | "third_party";
}
export class SupplyQueryDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;
  @ApiPropertyOptional({ enum: ["active", "archived"] })
  @IsOptional()
  @IsIn(["active", "archived"])
  status?: "active" | "archived";
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}
export class ArtistProfileDto extends SupplyFieldsDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
}
export class MerchantProfileDto extends ArtistProfileDto {
  @ApiProperty({ enum: ["self_operated", "third_party"] }) kind!: string;
}
class SupplyPageDto {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
export class ArtistPageDto extends SupplyPageDto {
  @ApiProperty({ type: ArtistProfileDto, isArray: true })
  items!: ArtistProfileDto[];
}
export class MerchantPageDto extends SupplyPageDto {
  @ApiProperty({ type: MerchantProfileDto, isArray: true })
  items!: MerchantProfileDto[];
}
