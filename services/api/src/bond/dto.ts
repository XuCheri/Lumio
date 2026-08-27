import { ApiProperty } from "@nestjs/swagger";
import { schema, type BondView } from "@lumio/shared";
import { Transform } from "class-transformer";
import { IsIn, IsString, Length, Matches } from "class-validator";

const TYPES = schema.RelationshipType.options;
const STATUSES = ["none", "invited", "bonded"] as const;

export class BondPartnerDto {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty({ type: String })
  nickname!: string;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl!: string | null;
}

export class BondViewDto implements BondView {
  @ApiProperty({ type: String, enum: STATUSES })
  status!: (typeof STATUSES)[number];

  @ApiProperty({ type: String, enum: TYPES, nullable: true })
  type!: (typeof TYPES)[number] | null;

  @ApiProperty({ type: String, nullable: true })
  code!: string | null;

  @ApiProperty({ type: BondPartnerDto, nullable: true })
  partner!: BondPartnerDto | null;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  anniversary!: string | null;
}

export class BondInviteDto {
  @ApiProperty({ type: String, enum: TYPES, example: "couple" })
  @IsIn(TYPES)
  type!: (typeof TYPES)[number];
}

export class BondAcceptDto {
  @ApiProperty({ type: String, example: "LUMIO-AB12CD" })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(6, 32)
  @Matches(/^[A-Z0-9-]+$/, { message: "邀请码格式不对" })
  code!: string;
}
