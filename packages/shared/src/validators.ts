/**
 * 鉴权字段校验（FE/BE 共用，单一事实来源）。
 * 前端表单与后端入参用同一套规则，避免两端漂移。
 */

export const PHONE_RE = /^1[3-9]\d{9}$/;
export const CODE_RE = /^\d{4,6}$/;
/** 8–20 位，至少含一个字母和一个数字 */
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,20}$/;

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
