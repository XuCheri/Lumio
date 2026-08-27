import { describe, expect, it } from "vitest";

import {
  AuthSession,
  AuthUser,
  ChangePasswordInput,
  ChangePhoneInput,
  CODE_MAX_LENGTH,
  CODE_MIN_LENGTH,
  LoginOtpInput,
  LoginPasswordInput,
  NICKNAME_MAX_LENGTH,
  NicknameSchema,
  OtpScene,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PasswordSchema,
  PhoneSchema,
  RefreshInput,
  RegisterInput,
  ResetPasswordInput,
  SendOtpInput,
  UpdateProfileInput,
} from "./auth-contract";
import { GachaPool, PoolStatus } from "./schema";
import { mockPools } from "./mock";

describe("auth field schemas", () => {
  it("accepts mainland China mobile numbers and rejects boundary violations", () => {
    expect(PhoneSchema.safeParse("13800138000").success).toBe(true);
    expect(PhoneSchema.safeParse("19912345678").success).toBe(true);
    expect(PhoneSchema.safeParse("12800138000").success).toBe(false);
    expect(PhoneSchema.safeParse("1380013800").success).toBe(false);
    expect(PhoneSchema.safeParse("138001380000").success).toBe(false);
  });

  it("accepts only 4–6 digit OTP codes", () => {
    expect(CODE_MIN_LENGTH).toBe(4);
    expect(CODE_MAX_LENGTH).toBe(6);
    expect(LoginOtpInput.safeParse({ phone: "13800138000", code: "1234" }).success).toBe(true);
    expect(LoginOtpInput.safeParse({ phone: "13800138000", code: "123456" }).success).toBe(true);
    expect(LoginOtpInput.safeParse({ phone: "13800138000", code: "123" }).success).toBe(false);
    expect(LoginOtpInput.safeParse({ phone: "13800138000", code: "1234567" }).success).toBe(false);
    expect(LoginOtpInput.safeParse({ phone: "13800138000", code: "12ab" }).success).toBe(false);
  });

  it("requires 8–20 character passwords with both letters and digits", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(PASSWORD_MAX_LENGTH).toBe(20);
    expect(PasswordSchema.safeParse("a1234567").success).toBe(true);
    expect(PasswordSchema.safeParse("a1".repeat(10)).success).toBe(true);
    expect(PasswordSchema.safeParse("a123456").success).toBe(false);
    expect(PasswordSchema.safeParse(`${"a1".repeat(10)}x`).success).toBe(false);
    expect(PasswordSchema.safeParse("abcdefgh").success).toBe(false);
    expect(PasswordSchema.safeParse("12345678").success).toBe(false);
  });

  it("trims nicknames and enforces the 16-character maximum", () => {
    const nickname = "潮".repeat(NICKNAME_MAX_LENGTH);
    expect(NicknameSchema.parse(`  ${nickname}  `)).toBe(nickname);
    expect(NicknameSchema.safeParse(`${nickname}潮`).success).toBe(false);
  });
});

describe("auth request and response contracts", () => {
  const validUser = {
    id: "user-1",
    phone: "13800138000",
    nickname: "潮汐旅人",
    avatarUrl: null,
    level: 1,
    ageVerified: false,
    isCreator: false,
  };

  it("validates all auth request shapes", () => {
    expect(
      SendOtpInput.safeParse({ phone: "13800138000", scene: "register" })
        .success,
    ).toBe(true);
    expect(
      SendOtpInput.safeParse({ phone: "13800138000", scene: "unknown" })
        .success,
    ).toBe(false);
    expect(OtpScene.options).toEqual(["login", "register", "reset", "bind"]);
    expect(
      RegisterInput.safeParse({ phone: "13800138000", code: "123456", password: "Aa123456" }).success,
    ).toBe(true);
    expect(
      LoginPasswordInput.safeParse({ phone: "13800138000", password: "Aa123456", nickname: "ignored" }).success,
    ).toBe(true);
    expect(RefreshInput.safeParse({ refreshToken: "refresh-token" }).success).toBe(true);
    expect(RefreshInput.safeParse({ refreshToken: "" }).success).toBe(false);
    expect(
      ResetPasswordInput.safeParse({
        phone: "13800138000",
        code: "123456",
        password: "Aa123456",
      }).success,
    ).toBe(true);
    expect(
      ChangePasswordInput.safeParse({
        oldPassword: "Aa123456",
        newPassword: "Bb123456",
      }).success,
    ).toBe(true);
    expect(
      ChangePasswordInput.safeParse({
        oldPassword: "",
        newPassword: "Bb123456",
      }).success,
    ).toBe(false);
    expect(
      ChangePhoneInput.safeParse({ phone: "13900139000", code: "654321" }).success,
    ).toBe(true);
    expect(UpdateProfileInput.safeParse({ nickname: "潮汐" }).success).toBe(true);
    expect(UpdateProfileInput.safeParse({ nickname: "" }).success).toBe(false);
  });

  it("allows phone-less third-party users but rejects malformed public users", () => {
    expect(AuthUser.safeParse(validUser).success).toBe(true);
    expect(AuthUser.safeParse({ ...validUser, phone: null }).success).toBe(true);
    expect(AuthUser.safeParse({ ...validUser, phone: "123" }).success).toBe(false);
    expect(AuthUser.safeParse({ ...validUser, level: 0 }).success).toBe(false);
  });

  it("validates a complete auth session", () => {
    expect(
      AuthSession.safeParse({ user: validUser, accessToken: "access-token", refreshToken: "refresh-token" }).success,
    ).toBe(true);
    expect(AuthSession.safeParse({ user: validUser, accessToken: "", refreshToken: "refresh-token" }).success).toBe(
      false,
    );
  });
});

describe("PoolStatus", () => {
  it("publishes the complete pool lifecycle and is used by GachaPool", () => {
    expect(PoolStatus.options).toEqual(["draft", "scheduled", "live", "ending_soon", "ended"]);
    expect(GachaPool.safeParse({ ...mockPools[0], status: "draft" }).success).toBe(true);
    expect(GachaPool.safeParse({ ...mockPools[0], status: "unknown" }).success).toBe(false);
  });
});
