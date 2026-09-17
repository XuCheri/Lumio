import { z } from "zod";

import * as S from "./schema";

/**
 * 阶段 3（目录 / 资产 / 钱包 / 抽卡）的 HTTP 边界契约。
 *
 * 领域实体继续由 schema.ts 维护；这里仅组合面向客户端的请求与响应，
 * 让 Nest API、移动端和契约测试复用同一份运行时校验规则。
 */

/** GET /catalog/home：沿用现有首页聚合结构，避免移动端换接口时重写 UI。 */
export const CatalogHome = S.HomeFeed;
export type CatalogHome = z.infer<typeof CatalogHome>;

/** GET /wallet/ledger 中的单条不可变账本记录。金额为带符号变动值。 */
export const LedgerEntryView = z.object({
  id: z.string().min(1),
  kind: S.LedgerEntryType,
  title: z.string(),
  diamonds: z.number().int(),
  tickets: z.number().int(),
  balanceDiamonds: z.number().int().nullable().default(null),
  balanceTickets: z.number().int().nullable().default(null),
  orderId: z.string().min(1).nullable().default(null),
  createdAt: z.string(),
});
export type LedgerEntryView = z.infer<typeof LedgerEntryView>;

/** GET /me/ledger 的游标分页容器。 */
export const LedgerPage = z.object({
  items: z.array(LedgerEntryView),
  nextCursor: z.string().min(1).nullable(),
});
export type LedgerPage = z.infer<typeof LedgerPage>;

/** GET /assets 中的已拥有奖品；item 是展示所需的完整快照。 */
export const OwnedAsset = z.object({
  id: z.string().min(1),
  itemId: z.string().min(1),
  item: S.GachaItem,
  count: z.number().int().positive(),
  acquiredAt: z.string(),
});
export type OwnedAsset = z.infer<typeof OwnedAsset>;

/** 服务端权威的用户奖池进度。 */
export const PoolProgressView = z.object({
  poolId: z.string().min(1),
  /** 进度绑定的不可变池版本，禁止跨版本复用保底或收集计数。 */
  poolVersionId: z.string().min(1),
  collectedCount: z.number().int().nonnegative(),
  pity: z.number().int().nonnegative(),
});
export type PoolProgressView = z.infer<typeof PoolProgressView>;

/** POST /gacha/draw；用户身份只能从 access token 获取，不接受 userId。 */
export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]+$/;

export const DrawRequest = z.object({
  poolId: z.string().trim().min(1).max(128),
  poolVersionId: z.string().trim().min(1).max(128),
  mode: S.DrawMode,
  idempotencyKey: z.string().trim().min(8).max(128).regex(IDEMPOTENCY_KEY_RE),
});
export type DrawRequest = z.infer<typeof DrawRequest>;

/**
 * POST /gacha/draw 的原子事务结果：抽取记录、余额、进度与逐物品剩余库存
 * 来自同一次提交，客户端无需自行猜测或二次扣减。
 */
export const DrawResponse = z.object({
  draw: S.GachaDraw,
  wallet: S.Wallet,
  progress: PoolProgressView,
  remainingStock: z.record(z.string(), z.number().int().nonnegative()),
});
export type DrawResponse = z.infer<typeof DrawResponse>;
