import type { GachaPool } from "@lumio/shared";

import { useBond } from "@/store/bond";
import { useDrawSession } from "@/store/draw-session";
import { useGacha, type DrawKind } from "@/store/gacha";
import { useMembership } from "@/store/membership";

/**
 * 统一的抽卡入口：资格校验（绑定/会员配额/余额）→ 真实扣费抽卡 → 写入 drawSession。
 * 奖池页首抽与 draw 页「再抽一次」共用，保证规则一致：
 * - 绑定专属池未绑定拦截；绑定后 0 费且不占会员每日配额
 * - 会员免费池固定单抽（1 次配额 = 1 抽），先校验库存再扣配额
 */

export type DrawAttempt = { ok: true } | { ok: false; reason: string; action?: "membership" | "bond" };

let drawSeq = 0;

export function performDraw(pool: GachaPool, kind: DrawKind): DrawAttempt {
  if (pool.boundOnly && useBond.getState().status !== "bonded") {
    return { ok: false, reason: "绑定情侣/闺蜜后解锁该专属池", action: "bond" };
  }

  const g = useGacha.getState();
  const isFree = pool.unitPrice.amount === 0 && !pool.boundOnly;
  if (isFree) {
    kind = "single"; // 免费池固定单抽
    const m = useMembership.getState();
    if (!m.isMember()) return { ok: false, reason: "开通会员后可享每日免费扭蛋", action: "membership" };
    const c = g.canDraw(pool, kind);
    if (!c.ok) return { ok: false, reason: c.reason ?? "暂时无法抽卡" };
    if (!m.consumeFreeDraw()) return { ok: false, reason: "今日免费扭蛋次数已用完" };
  } else {
    const c = g.canDraw(pool, kind);
    if (!c.ok) return { ok: false, reason: c.reason ?? "暂时无法抽卡" };
  }

  try {
    const results = g.draw(pool, kind);
    useDrawSession.getState().setSession({ poolId: pool.id, kind, results, seq: ++drawSeq });
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}
