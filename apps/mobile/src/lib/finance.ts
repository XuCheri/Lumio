import {
  LedgerPage,
  OwnOrderDetail,
  OwnOrderPage,
  schema,
  type OwnOrderQuery,
} from "@lumio/shared";
import { authClient, http } from "./http";
import { useSession } from "@/store/session";
import { financeRead, type FinanceScope } from "./finance-state";

const current = (): FinanceScope => ({
  userId: useSession.getState().user?.id ?? null,
  epoch: authClient.getEpoch(),
});
function read(scope: FinanceScope, path: string, signal?: AbortSignal) {
  return financeRead(scope, current, () => http(path, { auth: true, signal }));
}
function params(
  limit: number,
  cursor?: string,
  status?: OwnOrderQuery["status"],
) {
  return `limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}${status ? `&status=${status}` : ""}`;
}
export const financeApi = {
  async wallet(scope: FinanceScope, signal?: AbortSignal) {
    return schema.Wallet.parse(await read(scope, "/me/wallet", signal));
  },
  async ledger(
    scope: FinanceScope,
    limit: number,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return LedgerPage.parse(
      await read(scope, `/me/ledger?${params(limit, cursor)}`, signal),
    );
  },
  async orders(
    scope: FinanceScope,
    limit: number,
    cursor?: string,
    status?: OwnOrderQuery["status"],
    signal?: AbortSignal,
  ) {
    return OwnOrderPage.parse(
      await read(scope, `/me/orders?${params(limit, cursor, status)}`, signal),
    );
  },
  async order(
    scope: FinanceScope,
    id: string,
    limit: number,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return OwnOrderDetail.parse(
      await read(
        scope,
        `/me/orders/${encodeURIComponent(id)}?${params(limit, cursor)}`,
        signal,
      ),
    );
  },
};
