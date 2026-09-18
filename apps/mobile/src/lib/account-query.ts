import type { DrawResponse, GachaPool, PoolProgressView, Wallet } from "@lumio/shared";

import { queryClient } from "./query";
import { libraryQueryKeys } from "./asset-library-state";

/** 受保护的账户数据必须以用户 ID 分桶，避免切换账号时复用上一个账号的缓存。 */
export const accountQueryKeys = {
  root: ["account"] as const,
  collections: (userId: string | null) => ["account", "collections", userId ?? "anonymous"] as const,
  collectionList: (userId: string | null, kind: "favorites" | "history", page: number) => ["account", "collections", userId ?? "anonymous", kind, page] as const,
  collectionState: (userId: string | null, poolId: string) => ["account", "collection-state", userId ?? "anonymous", poolId] as const,
  wallet: (userId: string | null) => ["account", "wallet", userId ?? "anonymous"] as const,
  ledgerRoot: (userId: string | null) => ["account", "ledger", userId ?? "anonymous"] as const,
  orders: (userId: string | null) => ["account", "orders", userId ?? "anonymous"] as const,
  ledger: (userId: string | null, limit: number, cursor?: string) =>
    ["account", "ledger", userId ?? "anonymous", limit, cursor ?? null] as const,
  assets: (userId: string | null) => ["account", "assets", userId ?? "anonymous"] as const,
  progress: (userId: string | null, poolId: string | null) =>
    ["account", "progress", userId ?? "anonymous", poolId ?? "none"] as const,
  membership: (userId: string | null) =>
    ["account", "membership", userId ?? "anonymous"] as const,
  bond: (userId: string | null) => ["account", "bond", userId ?? "anonymous"] as const,
  entitlements: (userId: string | null) =>
    ["account", "entitlements", userId ?? "anonymous"] as const,
  draws: (userId: string | null) => ["account", "draws", userId ?? "anonymous"] as const,
};

export const catalogQueryKeys = {
  home: ["home"] as const,
  pools: ["pools"] as const,
  dailyFree: ["dailyFree"] as const,
  pool: (id: string) => ["pool", id] as const,
};

function newIdempotencyKey(prefix: string): string {
  const id =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${id}`;
}

export function nextIdempotencyKey(prefix: string): string {
  return newIdempotencyKey(prefix);
}

/** 抽卡事务回执写入缓存：钱包即时可见，奖池库存走失效后的目录刷新。 */
export function applyDrawResult(
  userId: string,
  poolId: string,
  result: DrawResponse,
): void {
  queryClient.setQueryData(accountQueryKeys.wallet(userId), {
    userId,
    diamonds: result.wallet.diamonds,
    gachaTickets: result.wallet.gachaTickets,
    balanceCny: result.wallet.balanceCny,
  } satisfies Wallet);
  queryClient.setQueryData<PoolProgressView>(
    accountQueryKeys.progress(userId, poolId),
    result.progress,
  );
  queryClient.setQueryData<GachaPool>(catalogQueryKeys.pool(poolId), (old) => {
    if (!old) return old;
    return {
      ...old,
      collectedCount: result.progress.collectedCount,
      currentVersion: {
        ...old.currentVersion,
        items: old.currentVersion.items.map((item) => ({
          ...item,
          remainingStock: result.remainingStock[item.id] ?? item.remainingStock,
        })),
      },
    };
  });
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.wallet(userId) });
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.ledgerRoot(userId) });
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.assets(userId) });
  void queryClient.invalidateQueries({ queryKey: libraryQueryKeys.root(userId) });
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.entitlements(userId) });
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.draws(userId) });
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.membership(userId) });
  void queryClient.invalidateQueries({ queryKey: catalogQueryKeys.pools });
  void queryClient.invalidateQueries({ queryKey: catalogQueryKeys.home });
  void queryClient.invalidateQueries({ queryKey: catalogQueryKeys.dailyFree });
  void queryClient.invalidateQueries({ queryKey: catalogQueryKeys.pool(poolId) });
}

export function applyWalletUpdate(userId: string, wallet: Wallet): void {
  queryClient.setQueryData(accountQueryKeys.wallet(userId), wallet);
  void queryClient.invalidateQueries({ queryKey: accountQueryKeys.root });
}
