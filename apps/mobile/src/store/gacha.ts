import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { appStorage } from "@/lib/storage";
import {
  drawModeLabel,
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
 * 抽卡真实改变 余额 / 库存 / 收集进度 / 已拥有藏品 / 保底计数 / 流水账。
 * 本地持久化（刷新/重启保留）；接真实后端时，draw 改为服务端权威、本 store 只反映返回。
 */

export type DrawKind = DrawMode | "box";

export type LedgerEntry = {
  id: string;
  kind: "topup" | "draw" | "box" | "member";
  title: string;
  diamonds: number; // ±钻石变动
  tickets: number; // ±扭蛋券变动
  time: string;
};

type PoolRuntime = { collectedCount: number; stock: Record<string, number>; pity: number };

function seedRuntime(pool: GachaPool): PoolRuntime {
  const stock: Record<string, number> = {};
  for (const it of pool.currentVersion.items) stock[it.id] = it.remainingStock;
  return { collectedCount: pool.collectedCount, stock, pity: 0 };
}
const qtyOf = (pool: GachaPool, kind: DrawKind) =>
  kind === "box" ? pool.currentVersion.items.length : drawModeQuantity[kind];

/** 按数量拆分费用：钻石池下扭蛋券自动抵扣（1 券 = 1 抽），券不够的部分用钻石。 */
export function splitCostQty(pool: GachaPool, qty: number, wallet: Wallet): { diamonds: number; tickets: number } {
  const amount = pool.unitPrice.amount;
  if (amount === 0 || qty <= 0) return { diamonds: 0, tickets: 0 };
  if (pool.unitPrice.currency === "gacha_ticket") return { diamonds: 0, tickets: qty * amount };
  const useTickets = Math.min(wallet.gachaTickets, qty);
  return { diamonds: (qty - useTickets) * amount, tickets: useTickets };
}

/** 实际可出货数量（库存不足时按库存收敛，费用只按实际出货数结算） */
function realQtyOf(pool: GachaPool, kind: DrawKind, stock: Record<string, number>): number {
  if (kind === "box") return pool.currentVersion.items.filter((it) => (stock[it.id] ?? 0) > 0).length;
  const totalStock = Object.values(stock).reduce((a, b) => a + b, 0);
  return Math.min(qtyOf(pool, kind), totalStock);
}

function timeLabel(): string {
  const d = new Date();
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

let acqSeq = 0; // 单调获得序号，背包按"购买时间"排序用（越大越新）
let ledgerSeq = 0;

const entry = (kind: LedgerEntry["kind"], title: string, diamonds: number, tickets: number): LedgerEntry => ({
  id: `lg-${++ledgerSeq}`,
  kind,
  title,
  diamonds,
  tickets,
  time: timeLabel(),
});

type GachaState = {
  wallet: Wallet;
  owned: Record<string, number>;
  acquiredAt: Record<string, number>; // itemId -> 最近获得序号
  pools: Record<string, PoolRuntime>;
  ledger: LedgerEntry[];
  canDraw: (pool: GachaPool, kind: DrawKind) => { ok: boolean; reason?: string };
  draw: (pool: GachaPool, kind: DrawKind) => GachaDrawResultItem[];
  topUp: (diamonds: number, title?: string, kind?: "topup" | "member") => void;
};

export const useGacha = create<GachaState>()(
  persist(
    (set, get) => ({
      wallet: { ...mockWallet },
      owned: {},
      acquiredAt: {},
      pools: {},
      ledger: [],

  canDraw(pool, kind) {
    const s = get();
    const rt = s.pools[pool.id] ?? seedRuntime(pool);
    const realQty = realQtyOf(pool, kind, rt.stock);
    if (realQty <= 0) return { ok: false, reason: "已售罄" };
    const c = splitCostQty(pool, realQty, s.wallet);
    if (c.diamonds > s.wallet.diamonds || c.tickets > s.wallet.gachaTickets) return { ok: false, reason: "余额不足" };
    return { ok: true };
  },

  draw(pool, kind) {
    const s = get();
    const rt = s.pools[pool.id] ?? seedRuntime(pool);
    // 费用按实际可出货数结算（库存不足时不多收）
    const realQty = realQtyOf(pool, kind, rt.stock);
    if (realQty <= 0) throw new Error("已售罄");
    const c = splitCostQty(pool, realQty, s.wallet);
    if (c.diamonds > s.wallet.diamonds || c.tickets > s.wallet.gachaTickets) throw new Error("余额不足");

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
      results.push({
        position: results.length,
        itemId: it.id,
        name: it.name,
        rarity: it.rarity,
        thumbUrl: it.thumbUrl,
        duplicate: dup,
      });
    };

    if (kind === "box") {
      for (const it of pool.currentVersion.items) if ((stock[it.id] ?? 0) > 0) apply(it);
    } else {
      for (let i = 0; i < realQty; i++) {
        const inStock = pool.currentVersion.items.filter((it) => (stock[it.id] ?? 0) > 0);
        if (inStock.length === 0) break;
        const pityDue = pool.currentVersion.pityEvery ? pity + 1 >= pool.currentVersion.pityEvery : false;
        const pick = pickWithPity(inStock, Math.random, pityDue);
        apply(pick);
        pity = isRare(pick.rarity) ? 0 : pity + 1;
      }
    }

    if (results.length === 0) throw new Error("已售罄");

    const wallet = { ...s.wallet, diamonds: s.wallet.diamonds - c.diamonds, gachaTickets: s.wallet.gachaTickets - c.tickets };
    const short = realQty < qtyOf(pool, kind) ? `（库存不足，按 ${realQty} 抽结算）` : "";
    const label = (kind === "box" ? "抱盒" : drawModeLabel[kind]) + short;
    const ticketNote = pool.unitPrice.currency === "diamond" && c.tickets > 0 ? ` · 券抵 ${c.tickets} 抽` : "";
    const ledger =
      c.diamonds > 0 || c.tickets > 0
        ? [entry(kind === "box" ? "box" : "draw", `${pool.title} · ${label}${ticketNote}`, -c.diamonds, -c.tickets), ...s.ledger]
        : s.ledger;

    set({ wallet, owned, acquiredAt, ledger, pools: { ...s.pools, [pool.id]: { collectedCount: collected, stock, pity } } });
    return results;
  },

      topUp(diamonds, title = "钻石充值", kind = "topup") {
        set((s) => ({
          wallet: { ...s.wallet, diamonds: s.wallet.diamonds + diamonds },
          ledger: [entry(kind, title, diamonds, 0), ...s.ledger],
        }));
      },
    }),
    {
      name: "lumio-gacha",
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ wallet: s.wallet, owned: s.owned, acquiredAt: s.acquiredAt, pools: s.pools, ledger: s.ledger }),
      onRehydrateStorage: () => (state) => {
        // 模块级序号跟上已持久化的最大值，避免重启后 id/排序冲突
        if (!state) return;
        acqSeq = Math.max(0, ...Object.values(state.acquiredAt ?? {}));
        ledgerSeq = (state.ledger ?? []).reduce((m, e) => Math.max(m, Number(e.id.replace("lg-", "")) || 0), 0);
      },
    },
  ),
);
