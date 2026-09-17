import { ApiProperty } from "@nestjs/swagger";
import type {
  AuthSession as AuthSessionContract,
  AuthUser as AuthUserContract,
} from "@lumio/shared";

export class AuthUserDto implements AuthUserContract {
  @ApiProperty({ type: String, example: "clx-user-id" })
  id!: string;

  @ApiProperty({ type: String, example: "13800138000", nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, example: "潮汐旅人" })
  nickname!: string;

  @ApiProperty({
    type: String,
    example: "https://cdn.example.com/avatar.png",
    nullable: true,
  })
  avatarUrl!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    default: null,
    description: "个性签名；旧客户端只改昵称时保留",
  })
  bio!: string | null;

  @ApiProperty({ type: Number, example: 1, minimum: 1 })
  level!: number;

  @ApiProperty({ type: Boolean, example: false })
  ageVerified!: boolean;

  @ApiProperty({ type: Boolean, example: false })
  isCreator!: boolean;
}

export class AuthSessionDto implements AuthSessionContract {
  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty({ type: String, example: "eyJhbGciOi..." })
  accessToken!: string;

  @ApiProperty({ type: String, example: "eyJhbGciOi..." })
  refreshToken!: string;
}

export class TokenPairDto {
  @ApiProperty({ type: String, example: "eyJhbGciOi..." })
  accessToken!: string;

  @ApiProperty({ type: String, example: "eyJhbGciOi..." })
  refreshToken!: string;
}

export class OtpSentDto {
  @ApiProperty({ type: Boolean, example: true })
  sent!: true;

  @ApiProperty({
    type: String,
    required: false,
    example: "123456",
    description: "仅非生产环境返回，便于本地联调",
  })
  devCode?: string;
}

export class OkDto {
  @ApiProperty({ type: Boolean, example: true })
  ok!: true;
}

export class DeletedDto {
  @ApiProperty({ type: Boolean, example: true })
  deleted!: true;
}
