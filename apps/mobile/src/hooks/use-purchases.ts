import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useAccountAccess } from "./use-account";
import { authClient } from "@/lib/http";
import { purchases } from "@/lib/purchases";

export function usePurchases() {
  const state = useSyncExternalStore(
    purchases.subscribe,
    purchases.getState,
    purchases.getState,
  );
  return {
    ...state,
    supported: purchases.supported,
    buy: purchases.buy,
    reload: purchases.prepare,
    recover: () => purchases.recover(true),
  };
}

/** Mounted once above the router, so pending transactions survive navigation. */
export function usePurchaseRecovery() {
  const account = useAccountAccess();
  const epoch = useSyncExternalStore(
    authClient.subscribe,
    authClient.getEpoch,
    authClient.getEpoch,
  );
  useEffect(() => {
    purchases.setAccount(
      account.enabled && account.userId
        ? { userId: account.userId, epoch }
        : null,
    );
    if (account.enabled) void purchases.prepare();
    return () => purchases.setAccount(null);
  }, [account.enabled, account.userId, epoch]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void purchases.recover();
    });
    return () => subscription.remove();
  }, []);
}
