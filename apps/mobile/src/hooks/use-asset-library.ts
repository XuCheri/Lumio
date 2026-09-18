import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { FinanceScope } from "@/lib/finance-state";
import { assetLibraryApi, type AssetFilters } from "@/lib/asset-library";
import { libraryQueryKeys } from "@/lib/asset-library-state";
import { useFinanceAccount, refreshFinanceQuery } from "./use-finance";

function useLibraryPages<T>(
  parts: readonly unknown[],
  read: (
    scope: FinanceScope,
    cursor: string | undefined,
    signal: AbortSignal,
  ) => Promise<T>,
  nextCursor: (page: T) => string | null,
  enabled = true,
) {
  const account = useFinanceAccount();
  const queryKey = [
    ...libraryQueryKeys.root(account.userId),
    account.epoch,
    ...parts,
  ];
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => read(account.scope, pageParam, signal),
    getNextPageParam: (last) => nextCursor(last) ?? undefined,
    enabled: account.enabled && enabled,
    retry: false,
    gcTime: 0,
  });
  return { ...query, account, refresh: () => refreshFinanceQuery(queryKey) };
}
function useLibraryRecord<T>(
  parts: readonly unknown[],
  id: string,
  read: (scope: FinanceScope, id: string, signal: AbortSignal) => Promise<T>,
) {
  const account = useFinanceAccount();
  const queryKey = [
    ...libraryQueryKeys.root(account.userId),
    account.epoch,
    ...parts,
    id,
  ];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => read(account.scope, id, signal),
    enabled: account.enabled && !!id,
    retry: false,
    gcTime: 0,
  });
  return { ...query, account, refresh: () => refreshFinanceQuery(queryKey) };
}
export function useAssetLibrary(filters: AssetFilters = {}, limit = 20) {
  return useLibraryPages(
    ["assets", limit, filters],
    (scope, cursor, signal) =>
      assetLibraryApi.assets(scope, limit, cursor, filters, signal),
    (page) => page.nextCursor,
  );
}
export function useAssetLibraryDetail(id: string) {
  return useLibraryPages(
    ["asset", id],
    (scope, cursor, signal) => assetLibraryApi.asset(scope, id, cursor, signal),
    (page) => page.entitlements.nextCursor,
    !!id,
  );
}
export function useEntitlementLibrary(limit = 20) {
  return useLibraryPages(
    ["entitlements", limit],
    (scope, cursor, signal) =>
      assetLibraryApi.entitlements(scope, limit, cursor, signal),
    (page) => page.nextCursor,
  );
}
export function useEntitlementLibraryDetail(id: string) {
  return useLibraryRecord(["entitlement"], id, assetLibraryApi.entitlement);
}
export function useDrawLibrary() {
  return useLibraryPages(
    ["draws"],
    assetLibraryApi.draws,
    (page) => page.nextCursor,
  );
}
export function useDrawLibraryDetail(id: string) {
  return useLibraryRecord(["draw"], id, assetLibraryApi.draw);
}
