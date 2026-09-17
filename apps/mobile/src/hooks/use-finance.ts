import { useSyncExternalStore } from "react";
import {
  useInfiniteQuery,
  useQuery,
  type QueryKey,
} from "@tanstack/react-query";
import type { OwnOrderQuery } from "@lumio/shared";
import { useAccountAccess } from "./use-account";
import { authClient } from "@/lib/http";
import { financeApi } from "@/lib/finance";
import { accountQueryKeys } from "@/lib/account-query";
import { queryClient } from "@/lib/query";
import { resetFinancePages } from "@/lib/finance-query";

export function useFinanceAccount() {
  const account = useAccountAccess();
  const epoch = useSyncExternalStore(
    authClient.subscribe,
    authClient.getEpoch,
    authClient.getEpoch,
  );
  return { ...account, epoch, scope: { userId: account.userId, epoch } };
}
/** Reset to the first cursor, not a refetch of every old page. */
export async function refreshFinanceQuery(queryKey: QueryKey) {
  await resetFinancePages(queryClient, queryKey);
}
export function useFinanceWallet() {
  const account = useFinanceAccount();
  const queryKey = [
    ...accountQueryKeys.wallet(account.userId),
    "finance",
    account.epoch,
  ];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => financeApi.wallet(account.scope, signal),
    enabled: account.enabled,
    retry: false,
    gcTime: 0,
  });
  return { ...query, account, refresh: () => refreshFinanceQuery(queryKey) };
}
export function useFinanceLedger() {
  const account = useFinanceAccount(),
    limit = 20;
  const queryKey = [
    ...accountQueryKeys.ledgerRoot(account.userId),
    "pages",
    account.epoch,
    limit,
  ];
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      financeApi.ledger(account.scope, limit, pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: account.enabled,
    retry: false,
    gcTime: 0,
  });
  return { ...query, account, refresh: () => refreshFinanceQuery(queryKey) };
}
export function useOwnOrders(status?: OwnOrderQuery["status"]) {
  const account = useFinanceAccount(),
    limit = 20;
  const queryKey = [
    ...accountQueryKeys.orders(account.userId),
    "list",
    account.epoch,
    status ?? "all",
    limit,
  ];
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      financeApi.orders(account.scope, limit, pageParam, status, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: account.enabled,
    retry: false,
    gcTime: 0,
  });
  return { ...query, account, refresh: () => refreshFinanceQuery(queryKey) };
}
export function useOwnOrder(id: string) {
  const account = useFinanceAccount(),
    limit = 20;
  const queryKey = [
    ...accountQueryKeys.orders(account.userId),
    "detail",
    account.epoch,
    id,
    limit,
  ];
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      financeApi.order(account.scope, id, limit, pageParam, signal),
    getNextPageParam: (last) => last.ledger.nextCursor ?? undefined,
    enabled: account.enabled && !!id,
    retry: false,
    gcTime: 0,
  });
  return { ...query, account, refresh: () => refreshFinanceQuery(queryKey) };
}
