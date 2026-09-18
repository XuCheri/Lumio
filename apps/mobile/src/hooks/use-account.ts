import { useEffect, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  BondView,
  MembershipView,
  PoolProgressView,
  Wallet,
} from "@lumio/shared";

import { api } from "@/lib/api";
import { accountQueryKeys } from "@/lib/account-query";
import {
  USE_REAL_API,
  getAccessToken,
  hasHydratedTokens,
  hydrateTokens,
  subscribeTokenState,
} from "@/lib/http";
import { useBond } from "@/store/bond";
import { useGacha } from "@/store/gacha";
import { useMembership } from "@/store/membership";
import { useSession } from "@/store/session";

const EMPTY_MEMBERSHIP: MembershipView = {
  tier: "none",
  expiresAt: null,
  dailyUsed: 0,
  dailyDate: "1970-01-01",
  dailyFreeTotal: 0,
  dailyFreeLeft: 0,
  isMember: false,
};

const EMPTY_BOND: BondView = {
  status: "none",
  type: null,
  code: null,
  partner: null,
  anniversary: null,
};

export function maskPhone(phone: string | null | undefined): string {
  const raw = (phone ?? "").replace(/\D/g, "");
  if (raw.length < 7) return raw.length > 0 ? "已绑定" : "未绑定";
  return `${raw.slice(0, 3)}****${raw.slice(-4)}`;
}

export function formatDayLabel(value: string | null | undefined): string {
  if (!value) return "";
  if (/^\d{4}\.\d{1,2}\.\d{1,2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`;
}

export function useSessionHydrated(): boolean {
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
  const sessionReady = useSession((state) => state.ready);
  const sessionHydrated = useSessionHydrated();
  const token = useTokenHydrated();
  const ready = !USE_REAL_API || (sessionReady && sessionHydrated && token.hydrated);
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

/** 真实 API 读服务端会员；mock 模式映射本地 store，避免界面与抽卡门禁各说各话。 */
export function useMembershipStatus(): MembershipView {
  const localTier = useMembership((state) => state.tier);
  const localExpiresAt = useMembership((state) => state.expiresAt);
  const localDailyUsed = useMembership((state) => state.dailyUsed);
  const localDailyDate = useMembership((state) => state.dailyDate);
  const localIsMember = useMembership((state) => state.isMember());
  const localTotal = useMembership((state) => state.dailyFreeTotal());
  const localLeft = useMembership((state) => state.freeDrawsLeft());
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.membership(account.userId),
    queryFn: api.getMembership,
    enabled: account.enabled,
  });

  if (!account.isRealApi) {
    return {
      tier: localTier,
      expiresAt: localExpiresAt,
      dailyUsed: localDailyUsed,
      dailyDate: localDailyDate,
      dailyFreeTotal: localTotal,
      dailyFreeLeft: localLeft,
      isMember: localIsMember,
    };
  }
  return query.data ?? EMPTY_MEMBERSHIP;
}

/** 真实 API 读服务端绑定；mock 模式映射本地 store。 */
export function useBondStatus(): BondView {
  const local = useBond();
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.bond(account.userId),
    queryFn: api.getBond,
    enabled: account.enabled,
  });

  if (!account.isRealApi) {
    return {
      status: local.status === "bonded" ? "bonded" : "none",
      type: local.type,
      code: local.myCode,
      partner:
        local.status === "bonded"
          ? {
              id: "local-partner",
              nickname: local.partnerName,
              avatarUrl: local.partnerAvatar || null,
            }
          : null,
      anniversary: local.anniversary || null,
    };
  }
  return query.data ?? EMPTY_BOND;
}

export function useAccountEntitlements(enabled = true) {
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.entitlements(account.userId),
    queryFn: api.getEntitlements,
    enabled: enabled && (!account.isRealApi || account.enabled),
  });
  return { ...query, account };
}

export function useAccountDraws(limit = 20) {
  const account = useAccountAccess();
  const query = useQuery({
    queryKey: accountQueryKeys.draws(account.userId),
    queryFn: () => api.getDrawHistory({ limit }),
    enabled: account.enabled,
  });
  return { ...query, account };
}
