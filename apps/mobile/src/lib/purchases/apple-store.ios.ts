import type { Purchase, PurchaseIOS } from "expo-iap";
import type { AppleStore, StoreFailure, StorePurchase } from "./purchase-flow";

let sdk: typeof import("expo-iap") | null = null;
const transactions = new Map<string, PurchaseIOS>();
let emit: (purchase: StorePurchase) => void = () => {};
let failed: (error: StoreFailure) => void = () => {};

function remember(purchase: Purchase): StorePurchase | null {
  if (
    purchase.store !== "apple" ||
    !("transactionId" in purchase) ||
    !purchase.transactionId
  )
    return null;
  const ios = purchase as PurchaseIOS;
  transactions.set(ios.transactionId, ios);
  return {
    transactionId: ios.transactionId,
    productId: ios.productId,
    appAccountToken: ios.appAccountToken ?? null,
    state: ios.purchaseState,
  };
}

export const appleStore: AppleStore = {
  async connect(onPurchase, onError) {
    // Lazy loading lets Expo Go / a stale development binary report unavailable billing gracefully.
    const native = await import("expo-iap");
    emit = onPurchase;
    failed = onError;
    const updates = native.purchaseUpdatedListener((purchase) => {
      const normalized = remember(purchase);
      if (normalized) emit(normalized);
    });
    const errors = native.purchaseErrorListener((error) =>
      failed({
        code: error.code ?? "purchase-error",
        productId: error.productId,
      }),
    );
    try {
      if (!(await native.initConnection()))
        throw new Error("StoreKit unavailable");
      sdk = native;
    } catch (error) {
      updates.remove();
      errors.remove();
      throw error;
    }
  },
  async products(ids) {
    if (!sdk) throw new Error("StoreKit unavailable");
    const rows = await sdk.fetchProducts({ skus: ids, type: "all" });
    return (rows ?? [])
      .filter((p) => p.platform === "ios")
      .map((p) => ({
        id: p.id,
        price: p.price ?? null,
        currency: p.currency,
        displayPrice: p.displayPrice,
        type: "typeIOS" in p ? p.typeIOS : "unknown",
      }));
  },
  async buy(productId, token) {
    if (!sdk) throw new Error("StoreKit unavailable");
    try {
      const result = await sdk.requestPurchase({
        type: "in-app",
        request: {
          apple: {
            sku: productId,
            quantity: 1,
            appAccountToken: token,
            andDangerouslyFinishTransactionAutomatically: false,
          },
        },
      });
      // Native versions may return and emit the same transaction. The flow coalesces both.
      for (const purchase of Array.isArray(result)
        ? result
        : result
          ? [result]
          : []) {
        const normalized = remember(purchase);
        if (normalized) emit(normalized);
      }
    } catch (error) {
      failed({
        code: String((error as { code?: string })?.code ?? "purchase-error"),
        productId,
      });
      throw error;
    }
  },
  async pending() {
    if (!sdk) throw new Error("StoreKit unavailable");
    return (await sdk.getPendingTransactionsIOS())
      .map(remember)
      .filter((p): p is StorePurchase => p !== null);
  },
  async sync() {
    if (!sdk) throw new Error("StoreKit unavailable");
    await sdk.syncIOS();
  },
  async finish(purchase) {
    const native = transactions.get(purchase.transactionId);
    if (!sdk || !native) throw new Error("Missing native transaction");
    await sdk.finishTransaction({ purchase: native, isConsumable: false });
    transactions.delete(purchase.transactionId);
  },
};
