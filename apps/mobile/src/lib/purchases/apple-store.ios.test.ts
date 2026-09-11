import { beforeEach, expect, it, vi } from "vitest";
import type { PurchaseIOS } from "expo-iap";
const native = vi.hoisted(() => ({
  initConnection: vi.fn(),
  purchaseUpdatedListener: vi.fn(),
  purchaseErrorListener: vi.fn(),
  fetchProducts: vi.fn(),
  requestPurchase: vi.fn(),
  finishTransaction: vi.fn(),
  getPendingTransactionsIOS: vi.fn(),
  syncIOS: vi.fn(),
}));
vi.mock("expo-iap", () => native);
const receipt: PurchaseIOS = {
  id: "2000000000000001",
  transactionId: "2000000000000001",
  productId: "lumio.diamonds.30",
  appAccountToken: "8e6b732f-62ab-4a97-b269-383f78a7ee15",
  purchaseState: "purchased",
  store: "apple",
  transactionDate: 1789140000000,
  quantity: 1,
  isAutoRenewing: false,
};
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
});

it("registers listeners before connection, forwards actual SDK fields and never automatically finishes", async () => {
  const sequence: string[] = [];
  const remove = vi.fn();
  native.purchaseUpdatedListener.mockImplementation(() => {
    sequence.push("updates");
    return { remove };
  });
  native.purchaseErrorListener.mockImplementation(() => {
    sequence.push("errors");
    return { remove };
  });
  native.initConnection.mockImplementation(async () => {
    sequence.push("connect");
    return true;
  });
  native.fetchProducts.mockResolvedValue([
    {
      platform: "ios",
      id: "lumio.diamonds.30",
      price: 30,
      displayPrice: "¥30.00",
      currency: "CNY",
      typeIOS: "consumable",
    },
  ]);
  native.requestPurchase.mockResolvedValue(receipt);
  native.getPendingTransactionsIOS.mockResolvedValue([receipt]);
  const { appleStore } = await import("./apple-store.ios");
  const onPurchase = vi.fn(),
    onError = vi.fn();
  await appleStore.connect(onPurchase, onError);
  expect(sequence).toEqual(["updates", "errors", "connect"]);
  expect(await appleStore.products([receipt.productId])).toEqual([
    {
      id: receipt.productId,
      price: 30,
      displayPrice: "¥30.00",
      currency: "CNY",
      type: "consumable",
    },
  ]);
  await appleStore.buy(receipt.productId, receipt.appAccountToken!);
  expect(native.requestPurchase).toHaveBeenCalledWith({
    type: "in-app",
    request: {
      apple: {
        sku: receipt.productId,
        quantity: 1,
        appAccountToken: receipt.appAccountToken,
        andDangerouslyFinishTransactionAutomatically: false,
      },
    },
  });
  expect(native.finishTransaction).not.toHaveBeenCalled();
  const [pending] = await appleStore.pending();
  expect(pending.appAccountToken).toBe(receipt.appAccountToken);
  await appleStore.finish(pending);
  expect(native.finishTransaction).toHaveBeenCalledWith({
    purchase: receipt,
    isConsumable: false,
  });
  await appleStore.sync();
  expect(native.syncIOS).toHaveBeenCalledOnce();
  expect(onPurchase).toHaveBeenCalledWith(pending);
});

it("failed initialization cleans up native listeners before retry", async () => {
  const removeUpdate = vi.fn(),
    removeError = vi.fn();
  native.purchaseUpdatedListener.mockReturnValue({ remove: removeUpdate });
  native.purchaseErrorListener.mockReturnValue({ remove: removeError });
  native.initConnection
    .mockRejectedValueOnce(new Error("unavailable"))
    .mockResolvedValueOnce(true);
  const { appleStore } = await import("./apple-store.ios");
  await expect(appleStore.connect(vi.fn(), vi.fn())).rejects.toThrow(
    "unavailable",
  );
  expect(removeUpdate).toHaveBeenCalledOnce();
  expect(removeError).toHaveBeenCalledOnce();
  await appleStore.connect(vi.fn(), vi.fn());
  expect(native.initConnection).toHaveBeenCalledTimes(2);
});

it("Android and web import the unsupported adapter without loading the StoreKit module", async () => {
  const { appleStore } = await import("./apple-store");
  expect(appleStore).toBeNull();
  expect(native.initConnection).not.toHaveBeenCalled();
});
