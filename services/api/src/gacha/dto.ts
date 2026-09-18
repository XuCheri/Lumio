import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IDEMPOTENCY_KEY_RE, schema, type DrawMode } from "@lumio/shared";
import { Transform, Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from "class-validator";

export const DRAW_MODES = schema.DrawMode.options;
export type DrawModeValue = DrawMode;

export class DrawDto {
  @ApiProperty({ type: String, example: "pool-tidelight" })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @Length(1, 128)
  poolId!: string;

  @ApiProperty({ type: String, example: "pool-tidelight-v1" })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @Length(1, 128)
  poolVersionId!: string;

  @ApiProperty({ type: String, enum: DRAW_MODES, example: "single" })
  @IsIn(DRAW_MODES)
  mode!: DrawModeValue;

  @ApiProperty({
    type: String,
    minLength: 8,
    maxLength: 128,
    pattern: "^[A-Za-z0-9._:-]+$",
    example: "draw_01J6YQJ8M3AJ7Z6VYQ0B2QFX8R",
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @Length(8, 128)
  @Matches(IDEMPOTENCY_KEY_RE, {
    message: "idempotencyKey 只能包含字母、数字、点、下划线、冒号和连字符",
  })
  idempotencyKey!: string;
}

export class PoolIdParamDto {
  @ApiProperty({ type: String, example: "pool-tidelight" })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @Length(1, 128)
  poolId!: string;
}

export class DrawHistoryQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    type: String,
    minLength: 1,
    maxLength: 200,
    description: "上一页最后一条本人抽取记录 ID",
  })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  cursor?: string;
}
