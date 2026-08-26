import "reflect-metadata";

import assert from "node:assert/strict";
import test from "node:test";

import { PHONE_RE } from "@lumio/shared";
import { validate } from "class-validator";

import { LoginOtpDto, LoginPasswordDto, RegisterDto, SendOtpDto } from "./dto";

const VALID_PHONE = "13800138000";
const VALID_CODE = "123456";
const VALID_PASSWORD = "Lumio123";

function dto<T extends object>(Type: new () => T, values: Partial<T>): T {
  return Object.assign(new Type(), values);
}

test("注册和密码登录都会拒绝弱密码", async () => {
  const register = dto(RegisterDto, {
    phone: VALID_PHONE,
    code: VALID_CODE,
    password: "12345678",
  });
  const login = dto(LoginPasswordDto, {
    phone: VALID_PHONE,
    password: "password",
  });

  assert.ok(
    (await validate(register)).some((error) => error.property === "password"),
  );
  assert.ok(
    (await validate(login)).some((error) => error.property === "password"),
  );
});

test("注册和密码登录接受同一组合法密码规则", async () => {
  const register = dto(RegisterDto, {
    phone: VALID_PHONE,
    code: VALID_CODE,
    password: VALID_PASSWORD,
  });
  const login = dto(LoginPasswordDto, {
    phone: VALID_PHONE,
    password: VALID_PASSWORD,
  });

  assert.deepEqual(await validate(register), []);
  assert.deepEqual(await validate(login), []);
});

test("验证码不允许包含非数字字符", async () => {
  const login = dto(LoginOtpDto, { phone: VALID_PHONE, code: "12ab56" });

  assert.ok((await validate(login)).some((error) => error.property === "code"));
});

test("所有手机号 DTO 与 shared 使用同一条手机号规则", async () => {
  const invalidPhone = "12800138000";
  assert.equal(PHONE_RE.test(invalidPhone), false);

  const cases = [
    dto(RegisterDto, {
      phone: invalidPhone,
      code: VALID_CODE,
      password: VALID_PASSWORD,
    }),
    dto(LoginPasswordDto, { phone: invalidPhone, password: VALID_PASSWORD }),
    dto(SendOtpDto, { phone: invalidPhone }),
    dto(LoginOtpDto, { phone: invalidPhone, code: VALID_CODE }),
  ];

  for (const value of cases) {
    assert.ok(
      (await validate(value)).some((error) => error.property === "phone"),
    );
  }
});
