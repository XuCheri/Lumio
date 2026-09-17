import { describe, expect, it } from "vitest";
import {
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_MAX_PIXELS,
  PROFILE_AVATAR_SIZE,
  PROFILE_BIO_MAX_LENGTH,
  ProfileAvatarUrl,
  ProfileAvatarView,
  parseProfileAvatarUrl,
  profileAvatarUrl,
  profileAvatarPreviewUrl,
} from "./profile-contract";
import { AuthUser, UpdateProfileInput } from "./auth-contract";
import { User } from "./schema";

const id = "abcdefab-1234-4234-8234-abcdefabcdef";
const avatarUrl = `/api/profile/avatars/${id}`;
const previewUrl = `/api/auth/me/avatars/${id}`;
describe("个人资料与头像契约", () => {
  it("头像辅助函数只接受精确小写UUID公开路径，旧绝对URL仍可读取", () => {
    expect(profileAvatarUrl(id)).toBe(avatarUrl);
    expect(profileAvatarPreviewUrl(id)).toBe(previewUrl);
    expect(parseProfileAvatarUrl(avatarUrl)).toEqual({ id });
    expect(ProfileAvatarUrl.parse("https://example.test/old.jpg")).toBe(
      "https://example.test/old.jpg",
    );
    for (const url of [
      previewUrl,
      `${avatarUrl}?x=1`,
      `${avatarUrl}#x`,
      `${avatarUrl}/`,
      `${avatarUrl}\n`,
      `${avatarUrl}\r\n`,
      ` ${avatarUrl}`,
      avatarUrl.toUpperCase(),
      avatarUrl.replace("/avatars/", "/../avatars/"),
      avatarUrl.replace("/avatars/", "%2Favatars%2F"),
      "/api/admin/private",
      "//example.test/avatar.jpg",
    ])
      expect(parseProfileAvatarUrl(url), url).toBeNull();
    for (const invalid of [id.toUpperCase(), `${id}\n`, `${id}\r\n`, "../file"])
      expect(() => profileAvatarUrl(invalid)).toThrow();
    expect(ProfileAvatarUrl.safeParse(previewUrl).success).toBe(false);
  });
  it("只修改昵称保留可选字段语义，空签名和null头像明确清除", () => {
    expect(UpdateProfileInput.parse({ nickname: "  海盐  " })).toEqual({
      nickname: "海盐",
    });
    expect(
      UpdateProfileInput.parse({ nickname: "海盐", bio: "  ", avatarId: null }),
    ).toEqual({ nickname: "海盐", bio: "", avatarId: null });
    expect(
      UpdateProfileInput.parse({
        nickname: "海盐",
        bio: "  潮汐  ",
        avatarId: id,
      }).bio,
    ).toBe("潮汐");
    for (const input of [
      { bio: null },
      { bio: "字".repeat(61) },
      { avatarId: id.toUpperCase() },
      { avatarId: `${id}\n` },
      { avatarUrl: "https://example.test/other.jpg" },
    ])
      expect(
        UpdateProfileInput.safeParse({ nickname: "海盐", ...input }).success,
      ).toBe(false);
  });
  it("旧用户响应兼容缺bio，领域用户支持云端空签名", () => {
    const user = {
      id: "user",
      phone: null,
      nickname: "海盐",
      avatarUrl,
      level: 1,
      ageVerified: false,
      isCreator: false,
    };
    expect(AuthUser.parse(user).bio).toBeNull();
    expect(AuthUser.parse({ ...user, bio: "潮汐" }).bio).toBe("潮汐");
    expect(
      User.parse({ id: "user", nickname: "海盐", avatarUrl, bio: null }).bio,
    ).toBeNull();
  });
  it("上传回执绑定确切头像/预览路径与512平方WebP，拒绝私有字段", () => {
    const value = {
      id,
      status: "ready",
      avatarUrl,
      previewUrl,
      width: 512,
      height: 512,
      bytes: 1024,
      mime: "image/webp",
    };
    expect(ProfileAvatarView.parse(value)).toEqual(value);
    for (const change of [
      { width: 513 },
      { height: 1 },
      { bytes: 0 },
      { bytes: PROFILE_AVATAR_MAX_BYTES + 1 },
      { status: "pending" },
      { mime: "image/png" },
      { avatarUrl: previewUrl },
      { previewUrl: avatarUrl },
      { objectKey: "private/source" },
      { originalUrl: "https://example.test/source.jpg" },
    ])
      expect(ProfileAvatarView.safeParse({ ...value, ...change }).success).toBe(
        false,
      );
    expect([
      PROFILE_AVATAR_MAX_BYTES,
      PROFILE_AVATAR_MAX_PIXELS,
      PROFILE_AVATAR_SIZE,
      PROFILE_BIO_MAX_LENGTH,
    ]).toEqual([8388608, 24000000, 512, 60]);
  });
});
