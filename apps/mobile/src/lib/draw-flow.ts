import type { DrawMode, GachaPool } from "@lumio/shared";

import { api } from "@/lib/api";
import { applyDrawResult } from "@/lib/account-query";
import { USE_REAL_API } from "@/lib/http";
import { useBond } from "@/store/bond";
import { useDrawSession } from "@/store/draw-session";
import { useGacha, type DrawKind } from "@/store/gacha";
import { useMembership } from "@/store/membership";
import { useSession } from "@/store/session";

/**
 * 统一的抽卡入口：资格校验 → 扣费抽卡 → 写入 drawSession。
 * 奖池页首抽与 draw 页「再抽一次」共用。
 * 真实 API 下服务端权威；mock 仍走本地 useGacha。
 */

export type DrawAttempt = { ok: true } | { ok: false; reason: string; action?: "membership" | "bond" };

let drawSeq = 0;

function asDrawMode(kind: DrawKind): DrawMode {
  return kind;
}

function classifyDrawError(reason: string): DrawAttempt {
  if (reason.includes("会员") || reason.includes("免费扭蛋")) {
    return { ok: false, reason, action: "membership" };
  }
  if (reason.includes("绑定") || reason.includes("情侣") || reason.includes("闺蜜")) {
    return { ok: false, reason, action: "bond" };
  }
  return { ok: false, reason };
}

async function performServerDraw(pool: GachaPool, kind: DrawKind): Promise<DrawAttempt> {
  const userId = useSession.getState().user?.id;
  if (!userId) return { ok: false, reason: "请先登录" };

  try {
    const result = await api.draw({
      poolId: pool.id,
      poolVersionId: pool.currentVersion.id,
      mode: asDrawMode(kind),
    });
    applyDrawResult(userId, pool.id, result);
    useDrawSession.getState().setSession({
      poolId: pool.id,
      kind,
      results: result.draw.results,
      seq: ++drawSeq,
    });
    return { ok: true };
  } catch (error) {
    return classifyDrawError((error as Error).message || "抽取失败，请重试");
  }
}

function performLocalDraw(pool: GachaPool, kind: DrawKind): DrawAttempt {
  if (pool.boundOnly && useBond.getState().status !== "bonded") {
    return { ok: false, reason: "绑定情侣/闺蜜后解锁该专属池", action: "bond" };
  }

  const g = useGacha.getState();
  const isFree = pool.unitPrice.amount === 0 && !pool.boundOnly;
  if (isFree) {
    kind = "single";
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

export async function performDraw(pool: GachaPool, kind: DrawKind): Promise<DrawAttempt> {
  if (USE_REAL_API) return performServerDraw(pool, kind);
  return performLocalDraw(pool, kind);
}
