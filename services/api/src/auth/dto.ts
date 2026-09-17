import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  CODE_RE,
  NICKNAME_MAX_LENGTH,
  OtpScene,
  OTP_CODE_MAX_LENGTH,
  OTP_CODE_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RE,
  PHONE_LENGTH,
  PHONE_RE,
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_AVATAR_UUID_PATTERN,
} from "@lumio/shared";
import {
  IsOptional,
  IsIn,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from "class-validator";

export class RegisterDto {
  @ApiProperty({
    type: String,
    example: "13800138000",
    minLength: PHONE_LENGTH,
    maxLength: PHONE_LENGTH,
    pattern: PHONE_RE.source,
  })
  @Length(PHONE_LENGTH, PHONE_LENGTH)
  @Matches(PHONE_RE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({
    type: String,
    example: "123456",
    description: "短信验证码(dev mock)",
    minLength: OTP_CODE_MIN_LENGTH,
    maxLength: OTP_CODE_MAX_LENGTH,
    pattern: CODE_RE.source,
  })
  @Length(OTP_CODE_MIN_LENGTH, OTP_CODE_MAX_LENGTH)
  @Matches(CODE_RE, { message: "验证码必须为 4–6 位数字" })
  code!: string;

  @ApiProperty({
    type: String,
    example: "Aa123456",
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    pattern: PASSWORD_RE.source,
    description: "8–20 位，至少包含一个字母和一个数字",
  })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: "密码需为 8–20 位",
  })
  @Matches(PASSWORD_RE, { message: "密码需包含字母和数字" })
  password!: string;

  @ApiProperty({
    type: String,
    required: false,
    example: "潮汐旅人",
    maxLength: NICKNAME_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(NICKNAME_MAX_LENGTH)
  nickname?: string;
}

export class LoginPasswordDto {
  @ApiProperty({
    type: String,
    example: "13800138000",
    minLength: PHONE_LENGTH,
    maxLength: PHONE_LENGTH,
    pattern: PHONE_RE.source,
  })
  @Length(PHONE_LENGTH, PHONE_LENGTH)
  @Matches(PHONE_RE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({
    type: String,
    example: "Aa123456",
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    pattern: PASSWORD_RE.source,
    description: "8–20 位，至少包含一个字母和一个数字",
  })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: "密码需为 8–20 位",
  })
  @Matches(PASSWORD_RE, { message: "密码需包含字母和数字" })
  password!: string;
}

export class SendOtpDto {
  @ApiProperty({
    type: String,
    example: "13800138000",
    minLength: PHONE_LENGTH,
    maxLength: PHONE_LENGTH,
    pattern: PHONE_RE.source,
  })
  @Length(PHONE_LENGTH, PHONE_LENGTH)
  @Matches(PHONE_RE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({ type: String, enum: OtpScene.options, example: "login" })
  @IsIn(OtpScene.options)
  scene!: OtpScene;
}

export class LoginOtpDto {
  @ApiProperty({
    type: String,
    example: "13800138000",
    minLength: PHONE_LENGTH,
    maxLength: PHONE_LENGTH,
    pattern: PHONE_RE.source,
  })
  @Length(PHONE_LENGTH, PHONE_LENGTH)
  @Matches(PHONE_RE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({
    type: String,
    example: "123456",
    minLength: OTP_CODE_MIN_LENGTH,
    maxLength: OTP_CODE_MAX_LENGTH,
    pattern: CODE_RE.source,
  })
  @Length(OTP_CODE_MIN_LENGTH, OTP_CODE_MAX_LENGTH)
  @Matches(CODE_RE, { message: "验证码必须为 4–6 位数字" })
  code!: string;
}

export class RefreshDto {
  @ApiProperty({ type: String })
  @IsString()
  refreshToken!: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    type: String,
    example: "13800138000",
    minLength: PHONE_LENGTH,
    maxLength: PHONE_LENGTH,
    pattern: PHONE_RE.source,
  })
  @Length(PHONE_LENGTH, PHONE_LENGTH)
  @Matches(PHONE_RE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({
    type: String,
    example: "123456",
    minLength: OTP_CODE_MIN_LENGTH,
    maxLength: OTP_CODE_MAX_LENGTH,
    pattern: CODE_RE.source,
  })
  @Length(OTP_CODE_MIN_LENGTH, OTP_CODE_MAX_LENGTH)
  @Matches(CODE_RE, { message: "验证码必须为 4–6 位数字" })
  code!: string;

  @ApiProperty({
    type: String,
    example: "Aa123456",
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    pattern: PASSWORD_RE.source,
  })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: "密码需为 8–20 位",
  })
  @Matches(PASSWORD_RE, { message: "密码需包含字母和数字" })
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ type: String, example: "Aa123456" })
  @IsString()
  @Length(1, PASSWORD_MAX_LENGTH)
  oldPassword!: string;

  @ApiProperty({
    type: String,
    example: "Bb123456",
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    pattern: PASSWORD_RE.source,
  })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: "密码需为 8–20 位",
  })
  @Matches(PASSWORD_RE, { message: "密码需包含字母和数字" })
  newPassword!: string;
}

export class ChangePhoneDto {
  @ApiProperty({
    type: String,
    example: "13900139000",
    minLength: PHONE_LENGTH,
    maxLength: PHONE_LENGTH,
    pattern: PHONE_RE.source,
  })
  @Length(PHONE_LENGTH, PHONE_LENGTH)
  @Matches(PHONE_RE, { message: "手机号格式不正确" })
  phone!: string;

  @ApiProperty({
    type: String,
    example: "123456",
    minLength: OTP_CODE_MIN_LENGTH,
    maxLength: OTP_CODE_MAX_LENGTH,
    pattern: CODE_RE.source,
  })
  @Length(OTP_CODE_MIN_LENGTH, OTP_CODE_MAX_LENGTH)
  @Matches(CODE_RE, { message: "验证码必须为 4–6 位数字" })
  code!: string;
}

export class UpdateProfileDto {
  @ApiProperty({
    type: String,
    example: "潮汐旅人",
    minLength: 1,
    maxLength: NICKNAME_MAX_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @Length(1, NICKNAME_MAX_LENGTH)
  nickname!: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: PROFILE_BIO_MAX_LENGTH,
    description: "未提供时保留；修剪后的空字符串清除个性签名",
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @MaxLength(PROFILE_BIO_MAX_LENGTH)
  bio?: string;

  @ApiPropertyOptional({
    type: String,
    format: "uuid",
    pattern: `^${PROFILE_AVATAR_UUID_PATTERN}$`,
    minLength: 36,
    maxLength: 36,
    nullable: true,
    description: "本人已上传的头像编号；未提供时保留，null清除头像",
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @Length(36, 36)
  @Matches(new RegExp(`^${PROFILE_AVATAR_UUID_PATTERN}$`))
  avatarId?: string | null;
}

export class UploadProfileAvatarDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  requestId!: string;
}
