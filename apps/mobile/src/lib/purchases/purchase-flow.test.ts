import { describe, expect, it, vi } from "vitest";
import {
  commerceSkus,
  type CommerceStatus,
  type OrderView,
} from "@lumio/shared";
import {
  createPurchaseFlow,
  type AppleStore,
  type StoreFailure,
  type StorePurchase,
  type StoreProduct,
} from "./purchase-flow";

const token = "8e6b732f-62ab-4a97-b269-383f78a7ee15";
const order: OrderView = {
  orderId: "order-1",
  skuId: "diamonds_30",
  amountCny: 30,
  channel: "apple_iap",
  status: "pending",
  appleProductId: "lumio.diamonds.30",
  appAccountToken: token,
};
const receipt: StorePurchase = {
  transactionId: "2000000000000001",
  productId: "lumio.diamonds.30",
  appAccountToken: token,
  state: "purchased",
};
const product: StoreProduct = {
  id: "lumio.diamonds.30",
  price: 30,
  displayPrice: "¥30.00",
  currency: "CNY",
  type: "consumable",
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function fixture() {
  let onPurchase = (_: StorePurchase) => {};
  let onError = (_: StoreFailure) => {};
  const store = {
    connect: vi.fn<AppleStore["connect"]>(async (purchase, error) => {
      onPurchase = purchase;
      onError = error;
    }),
    products: vi.fn<AppleStore["products"]>(async () => [product]),
    buy: vi.fn<AppleStore["buy"]>(async () => {}),
    pending: vi.fn<AppleStore["pending"]>(async () => []),
    sync: vi.fn<AppleStore["sync"]>(async () => {}),
    finish: vi.fn<AppleStore["finish"]>(async () => {}),
  };
  const deps = {
    store,
    catalog: vi.fn(async () => commerceSkus),
    status: vi.fn(async (): Promise<CommerceStatus> => {
      const unavailable = { ready: false, missing: [] };
      return {
        channels: [{ channel: "apple_iap", ready: true, missing: [] }],
        storage: unavailable,
        sms: unavailable,
        oauth: { apple: unavailable, wechat: unavailable, qq: unavailable },
        devGrant: false,
      };
    }),
    create: vi.fn(async (_skuId: string) => ({ ...order })),
    confirm: vi.fn(
      async (_token: string, _id: string): Promise<OrderView> => ({
        ...order,
        status: "fulfilled",
      }),
    ),
    delivered: vi.fn((_user: string) => {}),
    isCurrent: vi.fn(() => true),
  };
  const flow = createPurchaseFlow(deps);
  flow.setAccount({ userId: "alice", epoch: 1 });
  return {
    flow,
    deps,
    store,
    emit: (purchase = receipt) => onPurchase(purchase),
    error: (code: string) => onError({ code }),
  };
}

describe("Apple purchase delivery and recovery", () => {
  it("fixed-term membership uses its own store product and waits for server fulfillment", async () => {
    const f = fixture();
    const memberProduct = {
      ...product,
      id: "lumio.membership.monthly",
      price: 15,
      displayPrice: "¥15.00",
      type: "non-renewing-subscription",
    };
    const memberOrder = {
      ...order,
      skuId: "membership_monthly",
      amountCny: 15,
      appleProductId: memberProduct.id,
    };
    f.store.products.mockResolvedValue([memberProduct]);
    f.deps.create.mockResolvedValue(memberOrder);
    f.deps.confirm.mockResolvedValue({ ...memberOrder, status: "fulfilled" });
    await f.flow.prepare();
    await f.flow.buy("membership_monthly");
    expect(f.store.buy).toHaveBeenCalledWith(memberProduct.id, token);
    expect(f.store.finish).not.toHaveBeenCalled();
    f.emit({ ...receipt, productId: memberProduct.id });
    await vi.waitFor(() => expect(f.flow.getState().phase).toBe("success"));
    expect(f.store.finish).toHaveBeenCalledOnce();
  });
  it("one recovered purchase cannot hide another unconfirmed purchase in the same queue", async () => {
    const f = fixture();
    const secondToken = "44b7932d-fbd6-4bb5-83f5-1c91ea11a20c";
    f.store.pending.mockResolvedValue([
      receipt,
      {
        ...receipt,
        transactionId: "2000000000000002",
        appAccountToken: secondToken,
      },
    ]);
    f.deps.confirm
      .mockRejectedValueOnce({ status: 503 })
      .mockResolvedValueOnce({
        ...order,
        status: "fulfilled",
        appAccountToken: secondToken,
      });
    await f.flow.prepare();
    expect(f.store.finish).toHaveBeenCalledOnce();
    expect(f.flow.getState().requiresSync).toBe(true);
    expect(f.flow.getState().phase).toBe("error");
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).not.toHaveBeenCalled();
    f.store.pending.mockResolvedValue([receipt]);
    await f.flow.recover(true);
    expect(f.flow.getState().requiresSync).toBe(false);
    expect(f.flow.getState().phase).toBe("success");
  });
  it("reads store prices, passes server UUID, waits for delivery and coalesces duplicate callbacks", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.delivered.mockClear();
    const confirmation = deferred<OrderView>();
    f.deps.confirm.mockReturnValue(confirmation.promise);
    await Promise.all([f.flow.buy("diamonds_30"), f.flow.buy("diamonds_30")]);
    expect(f.store.buy).toHaveBeenCalledOnce();
    expect(f.store.buy).toHaveBeenCalledWith(product.id, token);
    expect(f.flow.getState().products.diamonds_30.displayPrice).toBe("¥30.00");
    f.emit();
    f.emit();
    expect(f.deps.confirm).toHaveBeenCalledOnce();
    expect(f.deps.confirm).toHaveBeenCalledWith(token, receipt.transactionId);
    expect(f.store.finish).not.toHaveBeenCalled();
    confirmation.resolve({ ...order, status: "fulfilled" });
    await vi.waitFor(() => expect(f.flow.getState().phase).toBe("success"));
    expect(f.deps.delivered).toHaveBeenCalledOnce();
    expect(f.deps.delivered).toHaveBeenCalledWith("alice");
    expect(f.store.finish).toHaveBeenCalledOnce();
    f.emit();
    await Promise.resolve();
    expect(f.deps.confirm).toHaveBeenCalledOnce();
  });

  it("a server failure keeps the native purchase unfinished; a fresh app recovers without local order storage", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.confirm.mockRejectedValueOnce({ status: 503 });
    f.emit();
    await vi.waitFor(() => expect(f.flow.getState().phase).toBe("error"));
    expect(f.store.finish).not.toHaveBeenCalled();
    const next = createPurchaseFlow(f.deps);
    f.store.pending.mockResolvedValue([receipt]);
    next.setAccount({ userId: "alice", epoch: 2 });
    await next.prepare();
    expect(next.getState().phase).toBe("success");
    expect(f.deps.create).not.toHaveBeenCalled();
    expect(f.store.finish).toHaveBeenCalledOnce();
  });

  it("foreign App account receipts remain untouched and can be retried after switching to their owner", async () => {
    const f = fixture();
    f.store.pending.mockResolvedValue([receipt]);
    f.deps.confirm.mockRejectedValueOnce({ status: 404 });
    await f.flow.prepare();
    expect(f.store.finish).not.toHaveBeenCalled();
    expect(f.flow.getState().phase).toBe("ready");
    f.flow.setAccount({ userId: "bob", epoch: 2 });
    await f.flow.prepare();
    expect(f.store.finish).toHaveBeenCalledOnce();
    expect(f.deps.delivered).toHaveBeenCalledWith("bob");
  });

  it("switching accounts while creating an order never opens the purchase sheet with stale identity", async () => {
    const f = fixture();
    await f.flow.prepare();
    const created = deferred<OrderView>();
    f.deps.create.mockReturnValue(created.promise);
    const buying = f.flow.buy("diamonds_30");
    f.flow.setAccount({ userId: "bob", epoch: 2 });
    created.resolve(order);
    await buying;
    expect(f.store.buy).not.toHaveBeenCalled();
    expect(f.flow.getState().phase).toBe("idle");
  });

  it("switching accounts during server confirmation does not finish or refresh the new account", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.delivered.mockClear();
    const confirmation = deferred<OrderView>();
    f.deps.confirm.mockReturnValue(confirmation.promise);
    f.emit();
    f.flow.setAccount({ userId: "bob", epoch: 2 });
    confirmation.resolve({ ...order, status: "fulfilled" });
    await Promise.resolve();
    await Promise.resolve();
    expect(f.store.finish).not.toHaveBeenCalled();
    expect(f.deps.delivered).not.toHaveBeenCalled();
    expect(f.flow.getState().phase).toBe("idle");
  });

  it("a late product response from a previous login cannot replace the current product state", async () => {
    const f = fixture();
    const products = deferred<StoreProduct[]>();
    f.store.products.mockReturnValue(products.promise);
    const preparing = f.flow.prepare();
    await vi.waitFor(() => expect(f.store.products).toHaveBeenCalledOnce());
    f.flow.setAccount(null);
    products.resolve([product]);
    await preparing;
    expect(f.flow.getState().products).toEqual({});
    expect(f.flow.getState().busy).toBe(false);
  });

  it.each([
    { currency: "USD" },
    { price: 31 },
    { type: "auto-renewable-subscription" },
    { displayPrice: "" },
  ])(
    "does not sell an unavailable, mismatched or wrongly configured product %j",
    async (change) => {
      const f = fixture();
      f.store.products.mockResolvedValue([{ ...product, ...change }]);
      await f.flow.prepare();
      await f.flow.buy("diamonds_30");
      expect(f.deps.create).not.toHaveBeenCalled();
      expect(f.store.buy).not.toHaveBeenCalled();
    },
  );

  it("changed order details are rejected before the native payment request", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.create.mockResolvedValue({ ...order, amountCny: 31 });
    await f.flow.buy("diamonds_30");
    expect(f.store.buy).not.toHaveBeenCalled();
    expect(f.flow.getState().phase).toBe("error");
  });

  it.each([
    { status: "pending" },
    { appAccountToken: "another-order" },
    { appleProductId: "another-product" },
  ])(
    "an unconfirmed server response never finishes the transaction %j",
    async (change) => {
      const f = fixture();
      await f.flow.prepare();
      f.deps.delivered.mockClear();
      f.deps.confirm.mockResolvedValue({
        ...order,
        status: "fulfilled",
        ...change,
      } as OrderView);
      f.emit();
      await vi.waitFor(() => expect(f.flow.getState().phase).toBe("error"));
      expect(f.store.finish).not.toHaveBeenCalled();
      expect(f.deps.delivered).not.toHaveBeenCalled();
    },
  );

  it("finish failure can be retried against the same verified purchase", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.store.finish.mockRejectedValueOnce(new Error("interrupted"));
    f.emit();
    await vi.waitFor(() => expect(f.flow.getState().phase).toBe("error"));
    f.store.pending.mockResolvedValue([receipt]);
    await f.flow.recover(true);
    expect(f.store.finish).toHaveBeenCalledTimes(2);
    expect(f.deps.confirm).toHaveBeenCalledTimes(2);
    expect(f.flow.getState().phase).toBe("success");
  });

  it("cancelled payment returns to a retryable state without claiming delivery", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.delivered.mockClear();
    f.store.buy.mockImplementation(async () => {
      f.error("user-cancelled");
      throw new Error("cancelled");
    });
    await f.flow.buy("diamonds_30");
    expect(f.flow.getState().phase).toBe("ready");
    expect(f.deps.confirm).not.toHaveBeenCalled();
    expect(f.deps.delivered).not.toHaveBeenCalled();
  });

  it("deferred payment neither grants credit nor starts another purchase; later approval recovers", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.store.buy.mockImplementation(async () => {
      f.error("deferred-payment");
    });
    await f.flow.buy("diamonds_30");
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).toHaveBeenCalledOnce();
    expect(f.flow.getState().phase).toBe("pending");
    f.emit({ ...receipt, state: "pending" });
    expect(f.deps.confirm).not.toHaveBeenCalled();
    f.store.pending.mockResolvedValue([receipt]);
    await f.flow.recover(true);
    expect(f.flow.getState().phase).toBe("success");
  });

  it("no login or supported native bridge means no orders or confirmation calls", async () => {
    const f = fixture();
    const unsupported = createPurchaseFlow({ ...f.deps, store: null });
    unsupported.setAccount({ userId: "alice", epoch: 1 });
    await unsupported.prepare();
    await unsupported.buy("diamonds_30");
    f.flow.setAccount(null);
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    f.emit();
    expect(f.deps.create).not.toHaveBeenCalled();
    expect(f.deps.confirm).not.toHaveBeenCalled();
  });

  it("malformed binding cannot reach the confirmation endpoint", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.emit({ ...receipt, appAccountToken: null });
    expect(f.deps.confirm).not.toHaveBeenCalled();
    expect(f.store.finish).not.toHaveBeenCalled();
  });

  it("a synchronous login epoch change blocks work even before React updates the account binding", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.isCurrent.mockReturnValue(false);
    await f.flow.buy("diamonds_30");
    f.emit();
    await f.flow.recover(true);
    expect(f.deps.create).not.toHaveBeenCalled();
    expect(f.deps.confirm).not.toHaveBeenCalled();
    expect(f.store.sync).not.toHaveBeenCalled();
  });

  it("repeated manual recovery shares one store synchronization", async () => {
    const f = fixture();
    await f.flow.prepare();
    const sync = deferred<void>();
    f.store.sync.mockReturnValue(sync.promise);
    const one = f.flow.recover(true),
      two = f.flow.recover(true);
    await vi.waitFor(() => expect(f.store.sync).toHaveBeenCalledOnce());
    sync.resolve();
    await Promise.all([one, two]);
    expect(f.store.sync).toHaveBeenCalledOnce();
  });

  it("an uncertain confirmation blocks a second charge, including after reloading products", async () => {
    const f = fixture();
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    f.deps.confirm.mockRejectedValueOnce({ status: 503 });
    f.emit();
    await vi.waitFor(() => expect(f.flow.getState().phase).toBe("error"));
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    expect(f.flow.getState().requiresSync).toBe(true);
    expect(f.store.buy).toHaveBeenCalledOnce();
    expect(f.deps.create).toHaveBeenCalledOnce();
    f.store.pending.mockResolvedValue([receipt]);
    await f.flow.recover(true);
    expect(f.flow.getState().requiresSync).toBe(false);
  });

  it("an older purchase recovering in the background does not replace the new payment status", async () => {
    const f = fixture();
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    const oldToken = "44b7932d-fbd6-4bb5-83f5-1c91ea11a20c";
    f.deps.confirm.mockResolvedValue({
      ...order,
      appAccountToken: oldToken,
      status: "fulfilled",
    });
    f.emit({
      ...receipt,
      transactionId: "2000000000000002",
      appAccountToken: oldToken,
    });
    await vi.waitFor(() => expect(f.store.finish).toHaveBeenCalledOnce());
    expect(f.flow.getState().phase).toBe("pending");
  });

  it("startup recovery and background confirmation disable new payment until the outcome is known", async () => {
    const f = fixture();
    const queue = deferred<StorePurchase[]>();
    f.store.pending.mockReturnValueOnce(queue.promise);
    const preparing = f.flow.prepare();
    await vi.waitFor(() => expect(f.store.pending).toHaveBeenCalledOnce());
    expect(f.flow.getState().syncing).toBe(true);
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).not.toHaveBeenCalled();
    queue.resolve([]);
    await preparing;
    const confirmation = deferred<OrderView>();
    f.deps.confirm.mockReturnValueOnce(confirmation.promise);
    f.emit();
    expect(f.flow.getState().syncing).toBe(true);
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).not.toHaveBeenCalled();
    confirmation.resolve({ ...order, status: "fulfilled" });
    await vi.waitFor(() => expect(f.flow.getState().syncing).toBe(false));
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).toHaveBeenCalledOnce();
  });

  it("a failed startup queue check blocks a charge until recovery succeeds", async () => {
    const f = fixture();
    f.store.pending.mockRejectedValueOnce(new Error("store offline"));
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    expect(f.flow.getState().requiresSync).toBe(true);
    expect(f.deps.create).not.toHaveBeenCalled();
    await f.flow.recover(true);
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).toHaveBeenCalledOnce();
  });

  it("a failed catalogue refresh removes stale prices and cannot use the previously ready channel", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.status.mockRejectedValueOnce(new Error("offline"));
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    expect(f.flow.getState().products).toEqual({});
    expect(f.deps.create).not.toHaveBeenCalled();
  });

  it("an old session's failed confirmation cannot change UI before React binds the next login", async () => {
    const f = fixture();
    await f.flow.prepare();
    const confirmation = deferred<OrderView>();
    f.deps.confirm.mockReturnValueOnce(confirmation.promise);
    f.emit();
    f.deps.isCurrent.mockReturnValue(false);
    confirmation.resolve({ ...order, status: "pending" });
    await vi.waitFor(() => expect(f.flow.getState().syncing).toBe(false));
    expect(f.flow.getState().phase).toBe("ready");
    expect(f.store.finish).not.toHaveBeenCalled();
  });
});
