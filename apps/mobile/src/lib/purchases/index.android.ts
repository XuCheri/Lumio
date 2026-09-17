import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api";
import { authClient } from "../http";
import { accountQueryKeys } from "../account-query";
import { queryClient } from "../query";
import { useSession } from "@/store/session";
import { alipayStore } from "./alipay-store";
import { createAlipayFlow } from "./alipay-flow";

export const purchases = createAlipayFlow({
  store: alipayStore,
  storage: AsyncStorage,
  catalog: api.getCommerceCatalog,
  status: api.getCommerceStatus,
  create: api.prepareAlipayPurchase,
  reconcile: api.reconcileAlipayPurchase,
  cancel: api.cancelAlipayPurchase,
  pending: api.getPendingAlipayPurchases,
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
