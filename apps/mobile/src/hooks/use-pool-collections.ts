import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useFocusEffect } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { PoolCollectionKind } from "@lumio/shared";
import { api } from "@/lib/api";
import { accountQueryKeys } from "@/lib/account-query";
import { authClient } from "@/lib/http";
import { queryClient } from "@/lib/query";
import {
  runCollectionWrite,
  createCollectionViewRequests,
  sameCollectionScope,
  settleCollectionMutation,
  visibleCollectionMutation,
  type CollectionFavoriteAttempt,
  type CollectionMutationState,
  type CollectionScope,
} from "@/lib/collection-actions";
import { useSession } from "@/store/session";
import { useAccountAccess } from "./use-account";

function currentScope(): CollectionScope {
  const state = useSession.getState();
  return {
    userId: state.ready && state.isAuthed ? (state.user?.id ?? null) : null,
    epoch: authClient.getEpoch(),
  };
}
function useCollectionAccount() {
  const account = useAccountAccess();
  const epoch = useSyncExternalStore(
    authClient.subscribe,
    authClient.getEpoch,
    () => 0,
  );
  return {
    ...account,
    epoch,
    scope: { userId: account.enabled ? account.userId : null, epoch },
  };
}
export function useCollectionMutation(boundPoolId?: string) {
  const account = useCollectionAccount();
  const [state, setState] = useState<CollectionMutationState>({
    attempt: null,
    busy: false,
    error: "",
  });
  const running = useRef<CollectionFavoriteAttempt | null>(null);
  const active = visibleCollectionMutation(state, account.scope, boundPoolId);
  const setFavorite = async (poolId: string, favorite: boolean) => {
    if (
      !account.enabled ||
      (running.current &&
        sameCollectionScope(running.current.scope, account.scope))
    )
      return;
    // An unconfirmed result retains the original desired value until retry or reload.
    const attempt = active.attempt ?? {
      poolId,
      favorite,
      scope: account.scope,
    };
    running.current = attempt;
    setState({ attempt, busy: true, error: "" });
    try {
      await queryClient.cancelQueries({
        queryKey: accountQueryKeys.collectionState(
          attempt.scope.userId,
          attempt.poolId,
        ),
      });
      await runCollectionWrite(
        attempt.scope,
        currentScope,
        () => api.setPoolFavorite(attempt.poolId, attempt.favorite),
        (result) => {
          queryClient.setQueryData(
            accountQueryKeys.collectionState(
              attempt.scope.userId,
              attempt.poolId,
            ),
            result,
          );
          void queryClient.invalidateQueries({
            queryKey: accountQueryKeys.collections(attempt.scope.userId),
          });
          void queryClient.invalidateQueries({
            queryKey: accountQueryKeys.collectionState(
              attempt.scope.userId,
              attempt.poolId,
            ),
          });
        },
      );
      setState((current) =>
        settleCollectionMutation(current, attempt, currentScope(), null),
      );
    } catch (error) {
      setState((current) =>
        settleCollectionMutation(
          current,
          attempt,
          currentScope(),
          error instanceof Error
            ? error.message
            : "暂未确认收藏结果，请重试或刷新",
        ),
      );
    } finally {
      if (running.current === attempt) running.current = null;
    }
  };
  return {
    ...active,
    setFavorite,
    reset: () => {
      if (!active.busy) setState({ attempt: null, busy: false, error: "" });
    },
  };
}
export function useCollectionList(
  kind: PoolCollectionKind,
  page: number,
  enabled = true,
) {
  const account = useCollectionAccount();
  const query = useQuery({
    queryKey: accountQueryKeys.collectionList(account.userId, kind, page),
    queryFn: ({ signal }) =>
      api.getPoolCollections({ kind, page, pageSize: 20 }, signal),
    enabled: account.enabled && enabled,
  });
  const refetch = query.refetch;
  useFocusEffect(
    useCallback(() => {
      if (account.enabled && enabled && account.epoch === authClient.getEpoch())
        void refetch();
    }, [account.enabled, account.epoch, refetch, enabled]),
  );
  return { ...query, data: account.enabled ? query.data : undefined, account };
}
export function usePoolCollection(poolId: string | undefined) {
  const account = useCollectionAccount();
  const mutation = useCollectionMutation(poolId);
  const query = useQuery({
    queryKey: accountQueryKeys.collectionState(account.userId, poolId ?? ""),
    queryFn: ({ signal }) => api.getPoolCollectionState(poolId!, signal),
    enabled: account.enabled && !!poolId,
  });
  const [viewRequests] = useState(createCollectionViewRequests);
  const activePool = useRef(poolId);
  useEffect(() => {
    activePool.current = poolId;
    return () => viewRequests.invalidate();
  }, [poolId, account.userId, account.epoch, viewRequests]);
  const [viewError, setViewError] = useState<{
    scope: CollectionScope;
    poolId: string;
    message: string;
  } | null>(null);
  const recordView = useCallback(async () => {
    if (!account.enabled || !poolId) return;
    const scope = { userId: account.userId, epoch: account.epoch };
    const request = viewRequests.begin(poolId, scope);
    try {
      await runCollectionWrite(
        scope,
        currentScope,
        () => api.recordPoolView(poolId),
        () => {
          // A parallel view receipt may contain an older favorite value. Never
          // apply that field over a confirmed favorite mutation.
          void queryClient.invalidateQueries({
            queryKey: accountQueryKeys.collections(scope.userId),
          });
        },
      );
      if (request.isCurrent(activePool.current, currentScope()))
        setViewError(null);
    } catch (error) {
      if (request.isCurrent(activePool.current, currentScope()))
        setViewError({
          scope,
          poolId,
          message: error instanceof Error ? error.message : "浏览记录同步失败",
        });
    }
  }, [account.enabled, account.userId, account.epoch, poolId, viewRequests]);
  const refetch = query.refetch;
  useFocusEffect(
    useCallback(() => {
      if (
        account.enabled &&
        poolId &&
        account.epoch === authClient.getEpoch()
      ) {
        void refetch();
        void recordView();
      }
      return () => viewRequests.invalidate();
    }, [
      account.enabled,
      account.epoch,
      poolId,
      refetch,
      recordView,
      viewRequests,
    ]),
  );
  return {
    ...query,
    account,
    mutation,
    favorite: account.enabled && !!query.data?.favorite,
    viewError:
      viewError &&
      viewError.poolId === poolId &&
      sameCollectionScope(viewError.scope, account.scope)
        ? viewError.message
        : "",
    recordView,
    refresh: async () => {
      const result = await query.refetch();
      if (result.isSuccess) mutation.reset();
    },
  };
}
