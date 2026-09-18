import {
  AssetLibraryPage,
  AssetLibraryDetail,
  EntitlementLibraryPage,
  EntitlementLibraryItem,
  DrawLibraryPage,
  DrawLibraryItem,
  type AssetLibraryQuery,
} from "@lumio/shared";
import { authClient, http } from "./http";
import { useSession } from "@/store/session";
import { financeRead, type FinanceScope } from "./finance-state";

export type AssetFilters = Partial<
  Pick<AssetLibraryQuery, "q" | "rarity" | "theme" | "merchantId">
>;
function queryString(
  limit: number,
  cursor?: string,
  filters: AssetFilters = {},
) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  for (const [key, value] of Object.entries(filters))
    if (value) params.set(key, value);
  return params.toString();
}
function read(scope: FinanceScope, path: string, signal?: AbortSignal) {
  return financeRead(
    scope,
    () => ({
      userId: useSession.getState().user?.id ?? null,
      epoch: authClient.getEpoch(),
    }),
    () => http(path, { auth: true, signal }),
  );
}
export const assetLibraryApi = {
  async assets(
    scope: FinanceScope,
    limit: number,
    cursor?: string,
    filters?: AssetFilters,
    signal?: AbortSignal,
  ) {
    return AssetLibraryPage.parse(
      await read(
        scope,
        `/me/asset-library?${queryString(limit, cursor, filters)}`,
        signal,
      ),
    );
  },
  async asset(
    scope: FinanceScope,
    id: string,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return AssetLibraryDetail.parse(
      await read(
        scope,
        `/me/asset-library/${encodeURIComponent(id)}?${queryString(20, cursor)}`,
        signal,
      ),
    );
  },
  async entitlements(
    scope: FinanceScope,
    limit: number,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return EntitlementLibraryPage.parse(
      await read(
        scope,
        `/me/entitlement-library?${queryString(limit, cursor)}`,
        signal,
      ),
    );
  },
  async entitlement(scope: FinanceScope, id: string, signal?: AbortSignal) {
    return EntitlementLibraryItem.parse(
      await read(
        scope,
        `/me/entitlement-library/${encodeURIComponent(id)}`,
        signal,
      ),
    );
  },
  async draws(scope: FinanceScope, cursor?: string, signal?: AbortSignal) {
    return DrawLibraryPage.parse(
      await read(scope, `/me/draw-library?${queryString(20, cursor)}`, signal),
    );
  },
  async draw(scope: FinanceScope, id: string, signal?: AbortSignal) {
    return DrawLibraryItem.parse(
      await read(scope, `/me/draw-library/${encodeURIComponent(id)}`, signal),
    );
  },
};
