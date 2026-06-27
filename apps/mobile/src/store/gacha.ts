import { create } from "zustand";

import {
  drawModeQuantity,
  isRare,
  mockWallet,
  pickWithPity,
  type DrawMode,
  type GachaDrawResultItem,
  type GachaItem,
  type GachaPool,
  type Wallet,
} from "@lumio/shared";

/**
 * 抽卡有状态数据层（mock「假后端 DB」）。
 * 抽卡真实改变 余额 / 库存 / 收集进度 / 已拥有藏品 / 保底计数。
 * 内存态（刷新重置为 mock 种子）；接真实后端时，draw 改为服务端权威、本 store 只反映返回。
 */

export type DrawKind = DrawMode | "box";

type PoolRuntime = { collectedCount: number; stock: Record<string, number>; pity: number };

function seedRuntime(pool: GachaPool): PoolRuntime {
  const stock: Record<string, number> = {};
  for (const it of pool.currentVersion.items) stock[it.id] = it.remainingStock;
  return { collectedCount: pool.collectedCount, stock, pity: 0 };
}
const qtyOf = (pool: GachaPool, kind: DrawKind) =>
  kind === "box" ? pool.currentVersion.items.length : drawModeQuantity[kind];
const costOf = (pool: GachaPool, kind: DrawKind) => qtyOf(pool, kind) * pool.unitPrice.amount;
function balanceOf(wallet: Wallet, pool: GachaPool) {
  const c = pool.unitPrice.currency;
  return c === "diamond" ? wallet.diamonds : c === "gacha_ticket" ? wallet.gachaTickets : 0;
}

let acqSeq = 0; // 单调获得序号，背包按"购买时间"排序用（越大越新）

type GachaState = {
  wallet: Wallet;
  owned: Record<string, number>;
  acquiredAt: Record<string, number>; // itemId -> 最近获得序号
  pools: Record<string, PoolRuntime>;
  canDraw: (pool: GachaPool, kind: DrawKind) => { ok: boolean; reason?: string };
  draw: (pool: GachaPool, kind: DrawKind) => GachaDrawResultItem[];
  topUp: (diamonds: number) => void;
};

export const useGacha = create<GachaState>((set, get) => ({
  wallet: { ...mockWallet },
  owned: {},
  acquiredAt: {},
  pools: {},

  canDraw(pool, kind) {
    const s = get();
    const rt = s.pools[pool.id] ?? seedRuntime(pool);
    const totalStock = Object.values(rt.stock).reduce((a, b) => a + b, 0);
    if (totalStock <= 0) return { ok: false, reason: "已售罄" };
    if (costOf(pool, kind) > balanceOf(s.wallet, pool)) return { ok: false, reason: "余额不足" };
    return { ok: true };
  },

  draw(pool, kind) {
    const s = get();
    const rt = s.pools[pool.id] ?? seedRuntime(pool);
    const cost = costOf(pool, kind);
    if (cost > balanceOf(s.wallet, pool)) throw new Error("余额不足");

    const stock = { ...rt.stock };
    const owned = { ...s.owned };
    const acquiredAt = { ...s.acquiredAt };
    let collected = rt.collectedCount;
    let pity = rt.pity;
    const results: GachaDrawResultItem[] = [];

    const apply = (it: GachaItem) => {
      stock[it.id] = (stock[it.id] ?? 0) - 1;
      const dup = (owned[it.id] ?? 0) > 0;
      owned[it.id] = (owned[it.id] ?? 0) + 1;
      acquiredAt[it.id] = ++acqSeq;
      if (!dup) collected = Math.min(pool.collectionTotal, collected + 1);
      results.push({ itemId: it.id, name: it.name, rarity: it.rarity, thumbUrl: it.thumbUrl, duplicate: dup });
    };

    if (kind === "box") {
      for (const it of pool.currentVersion.items) if ((stock[it.id] ?? 0) > 0) apply(it);
    } else {
      const qty = qtyOf(pool, kind);
      for (let i = 0; i < qty; i++) {
        const inStock = pool.currentVersion.items.filter((it) => (stock[it.id] ?? 0) > 0);
        if (inStock.length === 0) break;
        const pityDue = pool.currentVersion.pityEvery ? pity + 1 >= pool.currentVersion.pityEvery : false;
        const pick = pickWithPity(inStock, Math.random, pityDue);
        apply(pick);
        pity = isRare(pick.rarity) ? 0 : pity + 1;
      }
    }

    if (results.length === 0) throw new Error("已售罄");

    const wallet = { ...s.wallet };
    if (pool.unitPrice.currency === "diamond") wallet.diamonds -= cost;
    else if (pool.unitPrice.currency === "gacha_ticket") wallet.gachaTickets -= cost;

    set({ wallet, owned, acquiredAt, pools: { ...s.pools, [pool.id]: { collectedCount: collected, stock, pity } } });
    return results;
  },

  topUp(diamonds) {
    set((s) => ({ wallet: { ...s.wallet, diamonds: s.wallet.diamonds + diamonds } }));
  },
}));
