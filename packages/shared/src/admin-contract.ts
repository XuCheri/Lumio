import { z } from "zod";

export const PlatformAdminRole = z.enum(["owner", "viewer"]);
export type PlatformAdminRole = z.infer<typeof PlatformAdminRole>;
export const AdminLoginInput = z
  .object({
    username: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[A-Za-z0-9._-]+$/),
    password: z
      .string()
      .min(12)
      .max(72)
      .refine(
        (value) => new TextEncoder().encode(value).length <= 72,
        "密码不能超过 72 个 UTF-8 字节",
      ),
  })
  .strict();
export type AdminLoginInput = z.infer<typeof AdminLoginInput>;
export const AdminProfile = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  role: PlatformAdminRole,
});
export type AdminProfile = z.infer<typeof AdminProfile>;
export const AdminAccountView = AdminProfile.extend({
  disabledAt: z.string().datetime().nullable(),
});
export type AdminAccountView = z.infer<typeof AdminAccountView>;
export const AdminDashboard = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalUsers: z.number().int().nonnegative(),
  activePools: z.number().int().nonnegative(),
  todayDraws: z.number().int().nonnegative(),
  totalEntitlements: z.number().int().nonnegative(),
});
export type AdminDashboard = z.infer<typeof AdminDashboard>;
