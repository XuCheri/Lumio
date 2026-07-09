import { ApiProperty } from "@nestjs/swagger";
import { IsOptional, IsString, Length, Matches, MaxLength, MinLength } from "class-validator";

const PHONE = /^1[3-9]\d{9}$/;

export class RegisterDto {
  @ApiProperty({ example: "13800138000" })
  @Matches(PHONE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({ example: "123456", description: "短信验证码(dev mock)" })
  @Length(4, 6)
  code!: string;

  @ApiProperty({ example: "Aa123456", minLength: 6 })
  @IsString()
  @MinLength(6, { message: "密码至少 6 位" })
  @MaxLength(64)
  password!: string;

  @ApiProperty({ required: false, example: "潮汐旅人" })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  nickname?: string;
}

export class LoginPasswordDto {
  @ApiProperty({ example: "13800138000" })
  @Matches(PHONE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({ example: "Aa123456" })
  @IsString()
  @MinLength(6)
  password!: string;
}

export class SendOtpDto {
  @ApiProperty({ example: "13800138000" })
  @Matches(PHONE, { message: "手机号格式不正确" })
  phone!: string;
}

export class LoginOtpDto {
  @ApiProperty({ example: "13800138000" })
  @Matches(PHONE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({ example: "123456" })
  @Length(4, 6)
  code!: string;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  refreshToken!: string;
}
