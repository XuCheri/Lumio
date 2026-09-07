import { describe, expect, it } from "vitest";
import { AdminLoginInput } from "./admin-contract";

describe("后台登录契约", () => {
  const input = { username: "operator", password: "LumioPassword2026!" };
  it("拒绝通过登录请求注入角色", () => {
    expect(AdminLoginInput.safeParse({ ...input, role: "owner" }).success).toBe(
      false,
    );
  });
  it("拒绝会被 bcrypt 截断的长密码，包括多字节文字", () => {
    for (const password of ["a".repeat(73), "水".repeat(25)])
      expect(AdminLoginInput.safeParse({ ...input, password }).success).toBe(
        false,
      );
    expect(
      AdminLoginInput.safeParse({ ...input, password: "水".repeat(24) })
        .success,
    ).toBe(true);
  });
  it("规范化账号但保留密码中的空白", () => {
    expect(
      AdminLoginInput.parse({
        ...input,
        username: " operator ",
        password: "  LongPassword2026! ",
      }),
    ).toEqual({ username: "operator", password: "  LongPassword2026! " });
  });
});
