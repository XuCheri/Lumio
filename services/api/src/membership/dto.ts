import { ApiProperty } from "@nestjs/swagger";
import type { MembershipView } from "@lumio/shared";

const TIERS = ["none", "monthly", "quarterly", "annual"] as const;

export class MembershipViewDto implements MembershipView {
  @ApiProperty({ type: String, enum: TIERS })
  tier!: (typeof TIERS)[number];

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  expiresAt!: string | null;

  @ApiProperty({ type: Number, minimum: 0 })
  dailyUsed!: number;

  @ApiProperty({ type: String, example: "2026-08-27" })
  dailyDate!: string;

  @ApiProperty({ type: Number, minimum: 0 })
  dailyFreeTotal!: number;

  @ApiProperty({ type: Number, minimum: 0 })
  dailyFreeLeft!: number;

  @ApiProperty({ type: Boolean })
  isMember!: boolean;
}
