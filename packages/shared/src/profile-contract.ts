import { z } from "zod";

export const PROFILE_BIO_MAX_LENGTH = 60;
export const PROFILE_AVATAR_MAX_BYTES = 8 * 1024 * 1024;
export const PROFILE_AVATAR_MAX_PIXELS = 24_000_000;
export const PROFILE_AVATAR_SIZE = 512;
export const PROFILE_AVATAR_UUID_PATTERN =
  "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
export const ProfileAvatarId = z
  .string()
  .length(36)
  .regex(new RegExp(`^${PROFILE_AVATAR_UUID_PATTERN}$`), "头像编号无效");
const avatarPath = new RegExp(
  `^/api/profile/avatars/(${PROFILE_AVATAR_UUID_PATTERN})$`,
);
export function parseProfileAvatarUrl(url: string): { id: string } | null {
  const matched = avatarPath.exec(url);
  return matched && matched[0] === url ? { id: matched[1]! } : null;
}
export function profileAvatarUrl(id: string): string {
  return `/api/profile/avatars/${ProfileAvatarId.parse(id)}`;
}
export function profileAvatarPreviewUrl(id: string): string {
  return `/api/auth/me/avatars/${ProfileAvatarId.parse(id)}`;
}
/** Existing absolute avatar URLs remain readable; only this exact local path is added. */
export const ProfileAvatarUrl = z
  .string()
  .refine(
    (url) =>
      parseProfileAvatarUrl(url) !== null ||
      z.string().url().safeParse(url).success,
    "头像地址无效",
  );
export const ProfileAvatarView = z
  .object({
    id: ProfileAvatarId,
    status: z.literal("ready"),
    avatarUrl: z.string(),
    previewUrl: z.string(),
    width: z.literal(PROFILE_AVATAR_SIZE),
    height: z.literal(PROFILE_AVATAR_SIZE),
    bytes: z.number().int().min(1).max(PROFILE_AVATAR_MAX_BYTES),
    mime: z.literal("image/webp"),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.avatarUrl !== `/api/profile/avatars/${value.id}`)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["avatarUrl"],
        message: "头像地址与上传编号不一致",
      });
    if (value.previewUrl !== `/api/auth/me/avatars/${value.id}`)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["previewUrl"],
        message: "头像预览地址与上传编号不一致",
      });
  });
export type ProfileAvatarView = z.infer<typeof ProfileAvatarView>;
