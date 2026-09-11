import { describe, expect, it, vi } from "vitest";
import {
  commerceSkus,
  type AlipayPrepared,
  type CommerceStatus,
  type OrderView,
} from "@lumio/shared";
import { createAlipayFlow } from "./alipay-flow";

const readyStatus: CommerceStatus = {
  channels: [{ channel: "alipay", ready: true, missing: [] }],
  storage: { ready: false, missing: [] },
  sms: { ready: false, missing: [] },
  oauth: {
    apple: { ready: false, missing: [] },
    wechat: { ready: false, missing: [] },
    qq: { ready: false, missing: [] },
  },
  devGrant: false,
};
const uuid = "00000000-0000-4000-8000-000000000001";
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function fixture() {
  let scope: { userId: string; epoch: number } | null = {
    userId: "a",
    epoch: 1,
  };
  const memory = new Map<string, string>();
  const order: OrderView = {
    orderId: `ali_${uuid}`,
    skuId: "diamonds_30",
    amountCny: 30,
    channel: "alipay",
    status: "pending",
    appleProductId: "lumio.diamonds.30",
    appAccountToken: null,
  };
  const prepared: AlipayPrepared = {
    order,
    orderString: "signed-order",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    environment: "sandbox",
  };
  const deps = {
    store: {
      requestId: vi.fn(() => uuid),
      pay: vi.fn(async () => ({ resultStatus: "9000" })),
    },
    storage: {
      getItem: vi.fn(async (key: string) => memory.get(key) ?? null),
      setItem: vi.fn(async (key: string, value: string) => {
        memory.set(key, value);
      }),
      removeItem: vi.fn(async (key: string) => {
        memory.delete(key);
      }),
    },
    catalog: vi.fn(async () => commerceSkus),
    status: vi.fn(async () => readyStatus),
    create: vi.fn(async () => prepared),
    reconcile: vi.fn(async () => ({
      ...order,
      status: "fulfilled" as OrderView["status"],
    })),
    cancel: vi.fn(async () => ({
      ...order,
      status: "fulfilled" as OrderView["status"],
    })),
    pending: vi.fn(async (_cursor?: string) => ({
      items: [] as OrderView[],
      nextCursor: null as string | null,
    })),
    delivered: vi.fn(),
    isCurrent: (account: { userId: string; epoch: number }) =>
      account.userId === scope?.userId && account.epoch === scope.epoch,
  };
  const flow = createAlipayFlow(deps);
  flow.setAccount(scope);
  return {
    deps,
    flow,
    order,
    prepared,
    memory,
    switchAccount(userId: string | null) {
      scope = userId ? { userId, epoch: (scope?.epoch ?? 0) + 1 } : null;
      flow.setAccount(scope);
    },
    invalidate() {
      scope = null;
    },
  };
}

describe("Android Alipay purchase and recovery", () => {
  it("disables unavailable channel and never creates an order", async () => {
    const f = fixture();
    f.deps.status.mockResolvedValue({
      ...readyStatus,
      channels: [
        { channel: "alipay", ready: false, missing: ["ALIPAY_PUBLIC_KEY"] },
      ],
    });
    await f.flow.prepare();
    await f.flow.buy("diamonds_30");
    await f.flow.recover();
    await f.flow.recover(true);
    expect(f.flow.getState().products).toEqual({});
    expect(f.flow.getState().message).toContain("暂未开放");
    expect(f.deps.create).not.toHaveBeenCalled();
    expect(f.deps.pending).not.toHaveBeenCalled();
  });
  it("persists a UUID before HTTP and SDK, waits for backend fulfillment and then removes only its own intent", async () => {
    const f = fixture();
    await f.flow.prepare();
    const query = deferred<OrderView>();
    f.deps.reconcile.mockReturnValue(query.promise);
    const task = f.flow.buy("diamonds_30");
    await vi.waitFor(() => expect(f.deps.reconcile).toHaveBeenCalled());
    expect(f.deps.storage.setItem.mock.invocationCallOrder[0]).toBeLessThan(
      f.deps.create.mock.invocationCallOrder[0]!,
    );
    expect(f.deps.create).toHaveBeenCalledWith("diamonds_30", uuid);
    expect(f.deps.store.pay).toHaveBeenCalledWith("signed-order", "sandbox");
    expect(f.flow.getState().phase).toBe("verifying");
    expect(f.deps.delivered).not.toHaveBeenCalled();
    expect(f.memory.has("lumio.alipay.intent.v1:a")).toBe(true);
    query.resolve({ ...f.order, status: "fulfilled" });
    await task;
    expect(f.deps.delivered).toHaveBeenCalledWith("a");
    expect(f.memory.size).toBe(0);
    expect(f.flow.getState().phase).toBe("success");
  });
  it("native success alone cannot grant anything; retry uses exactly the same request and cannot switch products", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.reconcile.mockResolvedValue(f.order);
    await f.flow.buy("diamonds_30");
    expect(f.flow.getState().phase).toBe("pending");
    expect(f.deps.delivered).not.toHaveBeenCalled();
    await f.flow.buy("diamonds_6");
    expect(f.deps.create).toHaveBeenCalledTimes(1);
    await f.flow.buy("diamonds_30");
    expect(f.deps.store.requestId).toHaveBeenCalledTimes(1);
    expect(f.deps.create.mock.calls).toEqual([
      ["diamonds_30", uuid],
      ["diamonds_30", uuid],
    ]);
  });
  it("cancel, unknown and native exceptions all query the actual backend payment", async () => {
    for (const status of ["6001", "8000", "6004", "throw"]) {
      const f = fixture();
      await f.flow.prepare();
      if (status === "throw")
        f.deps.store.pay.mockRejectedValue(new Error("native failed"));
      else f.deps.store.pay.mockResolvedValue({ resultStatus: status });
      await f.flow.buy("diamonds_30");
      expect(
        status === "6001" ? f.deps.cancel : f.deps.reconcile,
      ).toHaveBeenCalledWith(f.order.orderId);
      expect(f.flow.getState().phase).toBe("success");
    }
  });
  it("storage write failure stops before ordering or invoking native payment", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.storage.setItem.mockRejectedValue(new Error("disk full"));
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).not.toHaveBeenCalled();
    expect(f.deps.store.pay).not.toHaveBeenCalled();
    expect(f.flow.getState().phase).toBe("error");
  });
  it("a lost create response is recovered using the persisted intent without opening the cashier", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.create.mockRejectedValueOnce(
      new Error("network after server commit"),
    );
    await f.flow.buy("diamonds_30");
    expect(f.flow.getState().requiresSync).toBe(true);
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).toHaveBeenCalledTimes(1);
    await f.flow.recover(true);
    expect(f.deps.create).toHaveBeenLastCalledWith("diamonds_30", uuid);
    expect(f.deps.store.pay).not.toHaveBeenCalled();
    expect(f.deps.delivered).toHaveBeenCalledWith("a");
    expect(f.memory.size).toBe(0);
  });
  it("deduplicates rapid taps and foreground sync while native payment is open", async () => {
    const f = fixture();
    await f.flow.prepare();
    const pay = deferred<{ resultStatus: string }>();
    f.deps.store.pay.mockReturnValue(pay.promise);
    const first = f.flow.buy("diamonds_30");
    await vi.waitFor(() => expect(f.deps.store.pay).toHaveBeenCalledTimes(1));
    await Promise.all([
      f.flow.buy("diamonds_30"),
      f.flow.recover(),
      f.flow.prepare(),
    ]);
    expect(f.deps.create).toHaveBeenCalledTimes(1);
    expect(f.deps.reconcile).not.toHaveBeenCalled();
    pay.resolve({ resultStatus: "9000" });
    await first;
  });
  it("account switch during native payment never confirms or grants the previous user's result to the new account", async () => {
    const f = fixture();
    await f.flow.prepare();
    const pay = deferred<{ resultStatus: string }>();
    f.deps.store.pay.mockReturnValue(pay.promise);
    const task = f.flow.buy("diamonds_30");
    await vi.waitFor(() => expect(f.deps.store.pay).toHaveBeenCalled());
    f.switchAccount("b");
    pay.resolve({ resultStatus: "9000" });
    await task;
    expect(f.deps.reconcile).not.toHaveBeenCalled();
    expect(f.deps.delivered).not.toHaveBeenCalled();
    expect(f.memory.has("lumio.alipay.intent.v1:a")).toBe(true);
    await vi.waitFor(() =>
      expect(f.flow.getState().products.diamonds_30).toBeDefined(),
    );
    f.switchAccount("a");
    await f.flow.prepare();
    expect(f.deps.delivered).toHaveBeenCalledWith("a");
  });
  it("auth epoch changes before React cleanup prevent native launch and account updates", async () => {
    const f = fixture();
    await f.flow.prepare();
    const request = deferred<AlipayPrepared>();
    f.deps.create.mockReturnValue(request.promise);
    const task = f.flow.buy("diamonds_30");
    await vi.waitFor(() => expect(f.deps.create).toHaveBeenCalled());
    f.invalidate();
    request.resolve(f.prepared);
    await task;
    expect(f.deps.store.pay).not.toHaveBeenCalled();
    expect(f.deps.reconcile).not.toHaveBeenCalled();
  });
  it("a delayed cleanup from an old login cannot overtake the same user's later storage reads", async () => {
    const f = fixture();
    f.memory.set(
      "lumio.alipay.intent.v1:a",
      JSON.stringify({ skuId: "diamonds_30", requestId: uuid }),
    );
    const gate = deferred<void>();
    f.deps.storage.removeItem.mockImplementation(async (key: string) => {
      await gate.promise;
      f.memory.delete(key);
    });
    const old = f.flow.recover();
    await vi.waitFor(() =>
      expect(f.deps.storage.removeItem).toHaveBeenCalled(),
    );
    f.switchAccount("b");
    await f.flow.prepare();
    f.switchAccount("a");
    const next = f.flow.prepare();
    await vi.waitFor(() => expect(f.flow.getState().syncing).toBe(true));
    expect(
      f.deps.storage.getItem.mock.calls.filter(([key]) => key.endsWith(":a")),
    ).toHaveLength(1);
    gate.resolve();
    await Promise.all([old, next]);
    expect(
      f.deps.storage.getItem.mock.calls.filter(([key]) => key.endsWith(":a")),
    ).toHaveLength(2);
    expect(f.flow.getState().phase).toBe("ready");
    expect(f.memory.size).toBe(0);
  });

  it("wrong amount, owner binding or order channel cannot reach the SDK", async () => {
    for (const patch of [
      { amountCny: 1 },
      { orderId: "other" },
      { channel: "apple_iap" as const },
    ]) {
      const f = fixture();
      await f.flow.prepare();
      f.deps.create.mockResolvedValue({
        ...f.prepared,
        order: { ...f.order, ...patch },
      });
      await f.flow.buy("diamonds_30");
      expect(f.deps.store.pay).not.toHaveBeenCalled();
      expect(f.flow.getState().requiresSync).toBe(true);
    }
  });
  it("expired and already fulfilled requests cannot reopen the native cashier", async () => {
    const f = fixture();
    await f.flow.prepare();
    f.deps.create.mockResolvedValue({ ...f.prepared, orderString: null });
    f.deps.reconcile.mockResolvedValue({ ...f.order, status: "cancelled" });
    await f.flow.buy("diamonds_30");
    expect(f.deps.store.pay).not.toHaveBeenCalled();
    expect(f.memory.size).toBe(0);
    expect(f.flow.getState().message).toContain("订单已关闭");
  });
  it("reinstall restores an unpaid server order and resumes the same UUID instead of making another charge", async () => {
    const f = fixture();
    f.deps.pending.mockResolvedValue({ items: [f.order], nextCursor: null });
    f.deps.reconcile.mockResolvedValue(f.order);
    await f.flow.prepare();
    expect(f.flow.getState().phase).toBe("pending");
    expect(JSON.parse(f.memory.get("lumio.alipay.intent.v1:a")!)).toEqual({
      skuId: "diamonds_30",
      requestId: uuid,
    });
    expect(f.deps.store.pay).not.toHaveBeenCalled();
    await f.flow.buy("diamonds_6");
    expect(f.deps.create).not.toHaveBeenCalled();
    await f.flow.buy("diamonds_30");
    expect(f.deps.create).toHaveBeenCalledWith("diamonds_30", uuid);
    expect(f.deps.store.requestId).not.toHaveBeenCalled();
    expect(f.deps.store.pay).toHaveBeenCalledTimes(1);
  });
  it("reinstall with no local intent discovers all server pages and reports a later failure even after another order succeeds", async () => {
    const f = fixture();
    f.deps.pending.mockImplementation(async (cursor?: string) =>
      cursor
        ? { items: [{ ...f.order, orderId: "ali_last" }], nextCursor: null }
        : { items: [f.order], nextCursor: "page2" },
    );
    f.deps.reconcile.mockImplementation(async (...args) => {
      if ((args as unknown[])[0] === "ali_last") throw new Error("retry later");
      return { ...f.order, status: "fulfilled" };
    });
    await f.flow.prepare();
    expect(f.deps.pending).toHaveBeenCalledWith("page2");
    expect(f.deps.delivered).toHaveBeenCalledWith("a");
    expect(f.flow.getState().requiresSync).toBe(true);
    expect(f.flow.getState().phase).toBe("error");
    expect(f.deps.store.pay).not.toHaveBeenCalled();
  });
});
