import { z } from "zod";
import {
  PROFILE_BIO_MAX_LENGTH,
  ProfileAvatarId,
  ProfileAvatarUrl,
} from "./profile-contract";

/** 中国大陆手机号：11 位，以 1[3-9] 开头。 */
export const PHONE_LENGTH = 11;
export const PHONE_RE = /^1[3-9]\d{9}$/;

/** 短信验证码：4–6 位数字。 */
export const OTP_CODE_MIN_LENGTH = 4;
export const OTP_CODE_MAX_LENGTH = 6;
export const OTP_CODE_RE = /^\d{4,6}$/;

/** 兼容既有命名，同时让规则只保留一份。 */
export const CODE_MIN_LENGTH = OTP_CODE_MIN_LENGTH;
export const CODE_MAX_LENGTH = OTP_CODE_MAX_LENGTH;
export const CODE_RE = OTP_CODE_RE;

/** 密码：8–20 位，至少包含一个英文字母和一个数字。 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 20;
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,20}$/;

/** 昵称最大长度。 */
export const NICKNAME_MAX_LENGTH = 16;

/** 验证码用途隔离，防止登录码被复用于注册、换绑等敏感操作。 */
export const OtpScene = z.enum(["login", "register", "reset", "bind"]);
export type OtpScene = z.infer<typeof OtpScene>;

export const PhoneSchema = z
  .string()
  .length(PHONE_LENGTH, "手机号应为 11 位")
  .regex(PHONE_RE, "手机号格式不正确");

export const OtpCodeSchema = z
  .string()
  .min(OTP_CODE_MIN_LENGTH, `验证码至少 ${OTP_CODE_MIN_LENGTH} 位`)
  .max(OTP_CODE_MAX_LENGTH, `验证码最多 ${OTP_CODE_MAX_LENGTH} 位`)
  .regex(OTP_CODE_RE, "验证码只能包含数字");

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `密码至少 ${PASSWORD_MIN_LENGTH} 位`)
  .max(PASSWORD_MAX_LENGTH, `密码最多 ${PASSWORD_MAX_LENGTH} 位`)
  .regex(PASSWORD_RE, "密码需同时包含字母和数字");

export const NicknameSchema = z
  .string()
  .trim()
  .max(NICKNAME_MAX_LENGTH, `昵称最多 ${NICKNAME_MAX_LENGTH} 个字符`);

export const SendOtpInput = z.object({
  phone: PhoneSchema,
  scene: OtpScene,
});
export type SendOtpInput = z.infer<typeof SendOtpInput>;

export const RegisterInput = z.object({
  phone: PhoneSchema,
  code: OtpCodeSchema,
  password: PasswordSchema,
  nickname: NicknameSchema.optional(),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginPasswordInput = z.object({
  phone: PhoneSchema,
  password: PasswordSchema,
});
export type LoginPasswordInput = z.infer<typeof LoginPasswordInput>;

export const LoginOtpInput = z.object({
  phone: PhoneSchema,
  code: OtpCodeSchema,
});
export type LoginOtpInput = z.infer<typeof LoginOtpInput>;

export const RefreshInput = z.object({
  refreshToken: z.string().min(1, "刷新令牌不能为空"),
});
export type RefreshInput = z.infer<typeof RefreshInput>;

export const ResetPasswordInput = z.object({
  phone: PhoneSchema,
  code: OtpCodeSchema,
  password: PasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordInput>;

export const ChangePasswordInput = z.object({
  oldPassword: z.string().min(1, "请输入原密码"),
  newPassword: PasswordSchema,
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordInput>;

export const ChangePhoneInput = z.object({
  phone: PhoneSchema,
  code: OtpCodeSchema,
});
export type ChangePhoneInput = z.infer<typeof ChangePhoneInput>;

export const UpdateProfileInput = z
  .object({
    nickname: z
      .string()
      .trim()
      .min(1, "请填写昵称")
      .max(NICKNAME_MAX_LENGTH, `昵称最多 ${NICKNAME_MAX_LENGTH} 个字符`),
    bio: z
      .string()
      .trim()
      .max(
        PROFILE_BIO_MAX_LENGTH,
        `个性签名最多 ${PROFILE_BIO_MAX_LENGTH} 个字符`,
      )
      .optional(),
    avatarId: ProfileAvatarId.nullable().optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof UpdateProfileInput>;

/** 鉴权接口对外暴露的用户字段，不包含密码摘要等敏感信息。 */
export const AuthUser = z.object({
  id: z.string().min(1),
  phone: PhoneSchema.nullable(),
  nickname: NicknameSchema,
  avatarUrl: ProfileAvatarUrl.nullable(),
  bio: z.string().nullable().default(null),
  level: z.number().int().min(1),
  ageVerified: z.boolean(),
  isCreator: z.boolean(),
});
export type AuthUser = z.infer<typeof AuthUser>;

export const AuthSession = z.object({
  user: AuthUser,
  accessToken: z.string().min(1, "访问令牌不能为空"),
  refreshToken: z.string().min(1, "刷新令牌不能为空"),
});
export type AuthSession = z.infer<typeof AuthSession>;
