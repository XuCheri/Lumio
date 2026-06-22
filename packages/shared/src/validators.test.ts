import { describe, expect, it } from "vitest";

import { assertCode, assertPassword, assertPhone, isCode, isPassword, isPhone, normPhone } from "./validators";

describe("isPhone", () => {
  it("accepts valid 11-digit CN mobiles (and tolerates spaces)", () => {
    expect(isPhone("13800138000")).toBe(true);
    expect(isPhone("138 0013 8000")).toBe(true);
    expect(isPhone("19912345678")).toBe(true);
  });
  it("rejects malformed numbers", () => {
    expect(isPhone("12345")).toBe(false);
    expect(isPhone("23800138000")).toBe(false); // 不以 1[3-9] 开头
    expect(isPhone("1380013800")).toBe(false); // 10 位
    expect(isPhone("abcdefghijk")).toBe(false);
  });
});

describe("isCode", () => {
  it("accepts 4–6 digits", () => {
    expect(isCode("1234")).toBe(true);
    expect(isCode("123456")).toBe(true);
  });
  it("rejects wrong length / non-digits", () => {
    expect(isCode("123")).toBe(false);
    expect(isCode("1234567")).toBe(false);
    expect(isCode("12ab")).toBe(false);
  });
});

describe("isPassword", () => {
  it("requires 8–20 chars with letters AND digits", () => {
    expect(isPassword("lumio2024")).toBe(true);
    expect(isPassword("Aa1aaaaa")).toBe(true);
  });
  it("rejects digits-only / letters-only / too short", () => {
    expect(isPassword("12345678")).toBe(false);
    expect(isPassword("abcdefgh")).toBe(false);
    expect(isPassword("ab12")).toBe(false);
    expect(isPassword("a1".repeat(11))).toBe(false); // 22 位，超长
  });
});

describe("normPhone", () => {
  it("strips all whitespace", () => {
    expect(normPhone(" 138 0013 8000 ")).toBe("13800138000");
  });
});

describe("assert* throw on invalid, pass on valid", () => {
  it("assertPhone", () => {
    expect(() => assertPhone("13800138000")).not.toThrow();
    expect(() => assertPhone("nope")).toThrow("手机号");
  });
  it("assertCode", () => {
    expect(() => assertCode("1234")).not.toThrow();
    expect(() => assertCode("1")).toThrow("验证码");
  });
  it("assertPassword", () => {
    expect(() => assertPassword("lumio2024")).not.toThrow();
    expect(() => assertPassword("short")).toThrow("密码");
  });
});
