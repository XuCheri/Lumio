/**
 * 鉴权字段校验（FE/BE 共用，单一事实来源）。
 * 前端表单与后端入参用同一套规则，避免两端漂移。
 */

import { CODE_RE, PASSWORD_RE, PHONE_RE } from "./auth-contract";

// 保留 validators 的旧导入路径；规则本身定义在 auth-contract。
export { CODE_RE, PASSWORD_RE, PHONE_RE } from "./auth-contract";

export const normPhone = (p: string) => p.replace(/\s+/g, "");

export const isPhone = (p: string) => PHONE_RE.test(normPhone(p));
export const isCode = (c: string) => CODE_RE.test(c.trim());
export const isPassword = (p: string) => PASSWORD_RE.test(p);

export function assertPhone(phone: string): void {
  if (!isPhone(phone)) throw new Error("请输入正确的手机号");
}
export function assertCode(code: string): void {
  if (!isCode(code)) throw new Error("请输入 4–6 位验证码");
}
export function assertPassword(pw: string): void {
  if (!isPassword(pw)) throw new Error("密码需 8–20 位，且含字母和数字");
}
