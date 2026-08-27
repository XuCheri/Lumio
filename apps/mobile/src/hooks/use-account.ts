import { useEffect, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PoolProgressView, Wallet } from "@lumio/shared";

import { api } from "@/lib/api";
import { accountQueryKeys } from "@/lib/account-query";
import {
  USE_REAL_API,
  getAccessToken,
  hasHydratedTokens,
  hydrateTokens,
  subscribeTokenState,
} from "@/lib/http";
import { useGacha } from "@/store/gacha";
import { useSession } from "@/store/session";

function useSessionHydrated(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => useSession.persist.onFinishHydration(onStoreChange),
    () => useSession.persist.hasHydrated(),
    () => false,
  );
}

function useTokenHydrated(): { hydrated: boolean; hasAccessToken: boolean } {
  useEffect(() => {
    void hydrateTokens();
  }, []);

  return {
    hydrated: useSyncExternalStore(subscribeTokenState, hasHydratedTokens, () => false),
    hasAccessToken: useSyncExternalStore(
      subscribeTokenState,
      () => Boolean(getAccessToken()),
      () => false,
    ),
  };
}

/**
 * 真实账户接口只在 session 和 token 都恢复、且二者指向已登录用户后才启用。
 * mock 模式不发送账户请求，页面继续读取本地 useGacha 状态。
 */
export function useAccountAccess() {
  const userId = useSession((state) => state.user?.id ?? null);
  const isAuthed = useSession((state) => state.isAuthed);
  const sessionHydrated = useSessionHydrated();
  const token = useTokenHydrated();
  const ready = !USE_REAL_API || (sessionHydrated && token.hydrated);
  const enabled = USE_REAL_API && ready && isAuthed && Boolean(userId) && token.hasAccessToken;

  return { enabled, isRealApi: USE_REAL_API, ready, userId };
}

export function useAccountWallet() {
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.wallet(account.userId),
    queryFn: api.getWallet,
    enabled: account.enabled,
  });

  return { ...query, account };
}

export function useAccountLedger(limit = 50) {
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.ledger(account.userId, limit),
    queryFn: () => api.getLedger({ limit }),
    enabled: account.enabled,
  });

  return { ...query, account };
}

export function useAccountAssets() {
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.assets(account.userId),
    queryFn: api.getAssets,
    enabled: account.enabled,
  });

  return { ...query, account };
}

/** 商城/奖池/个人中心共用：真实 API 读账户钱包，否则读本地 mock。 */
export function useWalletBalance(): Wallet {
  const local = useGacha((state) => state.wallet);
  const walletQuery = useAccountWallet();
  if (!walletQuery.account.isRealApi) return local;
  return (
    walletQuery.data ?? {
      userId: walletQuery.account.userId ?? "",
      diamonds: 0,
      gachaTickets: 0,
      balanceCny: 0,
    }
  );
}

/**
 * 用户在某池的收集进度。抽卡回执会直接写入同一缓存键，拉取只用于首屏与刷新后恢复。
 */
export function usePoolProgress(poolId: string | undefined) {
  const account = useAccountAccess();
  return useQuery({
    queryKey: accountQueryKeys.progress(account.userId, poolId ?? null),
    queryFn: async (): Promise<PoolProgressView | null> =>
      poolId ? api.getPoolProgress(poolId) : null,
    enabled: account.enabled && Boolean(poolId),
  });
}
