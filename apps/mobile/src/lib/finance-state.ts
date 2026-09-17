import { SessionChangedError } from "./auth-client";

export type FinanceScope = { userId: string | null; epoch: number };
export const sameFinanceScope = (a: FinanceScope, b: FinanceScope) =>
  !!a.userId && a.userId === b.userId && a.epoch === b.epoch;
export async function financeRead<T>(
  scope: FinanceScope,
  current: () => FinanceScope,
  read: () => Promise<T>,
): Promise<T> {
  if (!sameFinanceScope(scope, current())) throw new SessionChangedError();
  const value = await read();
  if (!sameFinanceScope(scope, current())) throw new SessionChangedError();
  return value;
}
export function collectedFinanceItems<T extends { id: string }>(
  pages: { items: T[] }[] | undefined,
): T[] {
  const seen = new Set<string>();
  return (pages ?? [])
    .flatMap((page) => page.items)
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
}
export const orderStatusLabel = {
  pending: "待支付",
  paid: "已支付，待入账",
  fulfilled: "已完成",
  cancelled: "已取消",
  refunding: "退款中",
  refunded: "已退款",
  failed: "失败",
} as const;
export function orderKindLabel(kind: string) {
  return (
    ({ topup: "充值", membership: "会员" } as Record<string, string>)[kind] ??
    kind
  );
}
export function orderChannelLabel(channel: string | null) {
  if (!channel) return "支付渠道未记录";
  return (
    (
      {
        apple_iap: "Apple App 内购买",
        alipay: "支付宝",
        wechat_pay: "微信支付",
      } as Record<string, string>
    )[channel] ?? channel
  );
}
export const historicalAmount = (amount: number) => `¥${amount.toFixed(2)}`;
export function financeDate(value: string) {
  // Financial records use Beijing time on every device; Hermes locale support varies.
  const d = new Date(new Date(value).getTime() + 8 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}（北京时间）`;
}
