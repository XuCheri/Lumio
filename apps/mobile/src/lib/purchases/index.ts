import { api } from "../api";
import { accountQueryKeys } from "../account-query";
import { queryClient } from "../query";
import { appleStore } from "./apple-store";
import { createPurchaseFlow } from "./purchase-flow";
import { authClient } from "../http";
import { useSession } from "@/store/session";

export const purchases = createPurchaseFlow({
  store: appleStore,
  catalog: api.getCommerceCatalog,
  status: api.getCommerceStatus,
  create: (skuId) => api.createOrder(skuId, "apple_iap"),
  confirm: api.recoverApplePurchase,
  isCurrent({ userId, epoch }) {
    const session = useSession.getState();
    return (
      session.ready &&
      session.isAuthed &&
      session.user?.id === userId &&
      authClient.getEpoch() === epoch
    );
  },
  delivered(userId) {
    void queryClient.invalidateQueries({
      queryKey: accountQueryKeys.wallet(userId),
    });
    void queryClient.invalidateQueries({
      queryKey: accountQueryKeys.membership(userId),
    });
    void queryClient.invalidateQueries({
      queryKey: accountQueryKeys.ledgerRoot(userId),
    });
    void queryClient.invalidateQueries({
      queryKey: accountQueryKeys.orders(userId),
    });
  },
});
