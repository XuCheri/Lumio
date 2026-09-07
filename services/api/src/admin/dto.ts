import { Transform } from "class-transformer";
import { IsByteLength, IsString, Length, Matches } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import type { PlatformAdminRole } from "@lumio/shared";

export class AdminLoginDto {
  @ApiProperty({ minLength: 3, maxLength: 64 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @Length(3, 64)
  @Matches(/^[A-Za-z0-9._-]+$/)
  username!: string;

  @ApiProperty({
    minLength: 12,
    maxLength: 72,
    description: "最多 72 个 UTF-8 字节",
    writeOnly: true,
  })
  @IsString()
  @Length(12, 72)
  @IsByteLength(12, 72)
  password!: string;
}

export class AdminProfileDto {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ enum: ["owner", "viewer"] }) role!: PlatformAdminRole;
}
export class AdminAccountDto extends AdminProfileDto {
  @ApiProperty({ type: String, nullable: true, format: "date-time" })
  disabledAt!: string | null;
}
export class AdminDashboardDto {
  @ApiProperty({ example: "2026-09-08" }) day!: string;
  @ApiProperty() totalUsers!: number;
  @ApiProperty() activePools!: number;
  @ApiProperty() todayDraws!: number;
  @ApiProperty() totalEntitlements!: number;
}
