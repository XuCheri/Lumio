import {
  AlipayOrderInput,
  type AlipayPending,
  type AlipayPrepared,
  type CommerceSku,
  type CommerceStatus,
  type OrderView,
} from "@lumio/shared";
import type { PurchaseState, StoreProduct } from "./purchase-flow";
import type { AlipayStore } from "./alipay-store";

type Account = { userId: string; epoch: number };
type Intent = { skuId: string; requestId: string };
class AccountChanged extends Error {}
const storageKey = (userId: string) => `lumio.alipay.intent.v1:${userId}`;

/** Persist the purchase intent before requesting an order. A retry can only reopen that same order. */
export function createAlipayFlow(deps: {
  store: AlipayStore | null;
  storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  };
  catalog(): Promise<CommerceSku[]>;
  status(): Promise<CommerceStatus>;
  create(skuId: string, requestId: string): Promise<AlipayPrepared>;
  reconcile(orderId: string): Promise<OrderView>;
  cancel(orderId: string): Promise<OrderView>;
  pending(cursor?: string): Promise<AlipayPending>;
  isCurrent(account: Account): boolean;
  delivered(userId: string): void;
}) {
  let account: Account | null = null;
  let state: PurchaseState = {
    phase: "idle",
    message: "",
    products: {},
    busy: false,
    syncing: false,
    requiresSync: false,
  };
  const listeners = new Set<() => void>();
  let buying = false;
  let channelReady: boolean | null = null;
  let preparing: { account: Account; promise: Promise<void> } | null = null;
  let recovering: { account: Account; promise: Promise<void> } | null = null;
  const update = (change: Partial<PurchaseState>) => {
    state = { ...state, ...change };
    listeners.forEach((fn) => fn());
  };
  const current = (scope: Account) =>
    scope === account && deps.isCurrent(scope);
  const check = (scope: Account) => {
    if (!current(scope)) throw new AccountChanged();
  };
  const storageJobs = new Map<string, Promise<unknown>>();
  async function storage<T>(
    scope: Account,
    action: (key: string) => Promise<T>,
  ): Promise<T> {
    const key = storageKey(scope.userId);
    const previous = storageJobs.get(key) ?? Promise.resolve();
    const job = previous
      .catch(() => undefined)
      .then(() => {
        check(scope);
        return action(key);
      });
    storageJobs.set(key, job);
    try {
      return await job;
    } finally {
      if (storageJobs.get(key) === job) storageJobs.delete(key);
    }
  }
  async function intent(scope: Account): Promise<Intent | null> {
    const raw = await storage(scope, (key) => deps.storage.getItem(key));
    check(scope);
    return raw ? AlipayOrderInput.parse(JSON.parse(raw)) : null;
  }
  const validateOrder = (order: OrderView, id: string, skuId?: string) => {
    if (
      order.orderId !== id ||
      order.channel !== "alipay" ||
      (skuId && order.skuId !== skuId)
    )
      throw new Error("order mismatch");
  };
  async function settle(
    scope: Account,
    order: OrderView,
    saved: Intent | null,
  ) {
    check(scope);
    if (order.status === "fulfilled") deps.delivered(scope.userId);
    if (
      !["pending", "paid"].includes(order.status) &&
      saved &&
      order.orderId === `ali_${saved.requestId.toLowerCase()}`
    ) {
      await storage(scope, (key) => deps.storage.removeItem(key));
      check(scope);
    }
  }

  async function recover(explicit = false): Promise<void> {
    const scope = account;
    if (
      !scope ||
      !current(scope) ||
      !deps.store ||
      buying ||
      state.busy ||
      channelReady === false
    )
      return;
    if (recovering?.account === scope) return recovering.promise;
    update({ syncing: true });
    const promise = (async () => {
      try {
        let saved = await intent(scope);
        let delivered = false;
        let waiting = false;
        const processed = new Set<string>();
        if (saved) {
          // A lost HTTP response is retried with the same persisted UUID, never a new purchase intent.
          const prepared = await deps.create(saved.skuId, saved.requestId);
          check(scope);
          const id = `ali_${saved.requestId.toLowerCase()}`;
          validateOrder(prepared.order, id, saved.skuId);
          const order = await deps.reconcile(id);
          check(scope);
          validateOrder(order, id, saved.skuId);
          await settle(scope, order, saved);
          waiting = ["pending", "paid"].includes(order.status);
          if (!waiting) saved = null;
          delivered = order.status === "fulfilled";
          processed.add(id);
        }
        let cursor: string | undefined;
        const cursors = new Set<string>();
        do {
          const page = await deps.pending(cursor);
          check(scope);
          for (const row of page.items) {
            if (processed.has(row.orderId)) continue;
            const order = await deps.reconcile(row.orderId);
            check(scope);
            validateOrder(order, row.orderId, row.skuId);
            await settle(scope, order, null);
            delivered ||= order.status === "fulfilled";
            if (["pending", "paid"].includes(order.status)) {
              waiting = true;
              // Reinstallation loses the device intent, not the server order. Resume its UUID instead of opening another charge.
              if (!saved) {
                saved = AlipayOrderInput.parse({
                  skuId: order.skuId,
                  requestId: order.orderId.replace(/^ali_/, ""),
                });
                await storage(scope, (key) =>
                  deps.storage.setItem(key, JSON.stringify(saved)),
                );
                check(scope);
              }
            }
            processed.add(row.orderId);
          }
          if (
            page.nextCursor &&
            (cursors.has(page.nextCursor) || cursors.size >= 50)
          )
            throw new Error("incomplete recovery");
          cursor = page.nextCursor ?? undefined;
          if (cursor) cursors.add(cursor);
        } while (cursor);
        check(scope);
        update({
          requiresSync: false,
          phase: waiting ? "pending" : delivered ? "success" : "ready",
          message: waiting
            ? "尚未确认到账，可继续支付同一商品，或稍后同步购买记录。"
            : delivered
              ? "支付宝购买已到账。"
              : explicit
                ? "购买记录已同步。"
                : "",
        });
      } catch (error) {
        if (!(error instanceof AccountChanged) && current(scope))
          update({
            requiresSync: true,
            phase: "error",
            message: "暂时无法同步支付宝订单，请稍后重试，勿重复付款。",
          });
      } finally {
        if (recovering?.account === scope) recovering = null;
        if (current(scope)) update({ syncing: false });
      }
    })();
    recovering = { account: scope, promise };
    return promise;
  }

  async function prepare(): Promise<void> {
    const scope = account;
    if (!scope || !current(scope) || !deps.store || buying) return;
    if (preparing?.account === scope) return preparing.promise;
    update({ phase: "loading", busy: true });
    const promise = (async () => {
      let ready = false;
      try {
        const [catalog, status] = await Promise.all([
          deps.catalog(),
          deps.status(),
        ]);
        check(scope);
        ready = status.channels.some(
          (row) => row.channel === "alipay" && row.ready,
        );
        channelReady = ready;
        const products: Record<string, StoreProduct> = {};
        if (ready)
          for (const sku of catalog)
            products[sku.skuId] = {
              id: sku.skuId,
              price: sku.amountCny,
              displayPrice: `¥${sku.amountCny.toFixed(2)}`,
              currency: "CNY",
              type: "alipay",
            };
        update({
          products,
          phase: "ready",
          message: ready ? "" : "支付宝支付暂未开放，请稍后再试。",
        });
      } catch (error) {
        if (!(error instanceof AccountChanged) && current(scope)) {
          channelReady = false;
          update({
            products: {},
            phase: "error",
            message: "无法读取购买信息，请稍后重试。",
          });
        }
      } finally {
        if (preparing?.account === scope) preparing = null;
        if (current(scope)) update({ busy: false });
      }
      if (ready && current(scope)) await recover();
    })();
    preparing = { account: scope, promise };
    return promise;
  }

  async function buy(skuId: string) {
    const scope = account;
    const product = state.products[skuId];
    if (
      !scope ||
      !current(scope) ||
      !deps.store ||
      !product ||
      buying ||
      state.busy ||
      state.syncing ||
      state.requiresSync
    )
      return;
    buying = true;
    update({ busy: true, phase: "purchasing", message: "正在准备支付宝付款…" });
    try {
      let saved = await intent(scope);
      if (saved && saved.skuId !== skuId) {
        update({
          phase: "pending",
          message: "上一笔付款尚未完成，请先继续支付原商品或同步购买记录。",
        });
        return;
      }
      if (!saved) {
        saved = AlipayOrderInput.parse({
          skuId,
          requestId: deps.store.requestId(),
        });
        await storage(scope, (key) =>
          deps.storage.setItem(key, JSON.stringify(saved)),
        );
        check(scope);
      }
      const prepared = await deps.create(skuId, saved.requestId);
      check(scope);
      const id = `ali_${saved.requestId.toLowerCase()}`;
      validateOrder(prepared.order, id, skuId);
      if (prepared.order.amountCny !== product.price)
        throw new Error("price changed");
      let resultStatus = "unknown";
      if (prepared.order.status === "pending" && prepared.orderString) {
        update({
          message:
            prepared.environment === "sandbox"
              ? "正在打开支付宝沙箱付款…"
              : "正在打开支付宝付款…",
        });
        try {
          resultStatus = (
            await deps.store.pay(prepared.orderString, prepared.environment)
          ).resultStatus;
        } catch {
          /* Even a native error may follow an actual payment. Always reconcile. */
        }
        check(scope);
      }
      update({ phase: "verifying", message: "正在确认支付宝到账结果…" });
      const order =
        resultStatus === "6001"
          ? await deps.cancel(id)
          : await deps.reconcile(id);
      check(scope);
      validateOrder(order, id, skuId);
      await settle(scope, order, saved);
      const done = order.status === "fulfilled";
      const pending = ["pending", "paid"].includes(order.status);
      update({
        requiresSync: false,
        phase: done ? "success" : pending ? "pending" : "ready",
        message: done
          ? "支付宝购买已到账。"
          : pending
            ? resultStatus === "6001"
              ? "你已退出付款。可继续支付同一商品，或稍后同步订单。"
              : "付款结果待确认，可继续支付同一商品或稍后同步订单。"
            : "订单已关闭，可重新选择商品。",
      });
    } catch (error) {
      if (!(error instanceof AccountChanged) && current(scope))
        update({
          requiresSync: true,
          phase: "error",
          message: "付款结果尚未确认，请先同步购买记录，勿重复付款。",
        });
    } finally {
      buying = false;
      if (current(scope)) update({ busy: false });
      else if (account && deps.isCurrent(account)) void prepare();
    }
  }
  return {
    prepare,
    recover,
    buy,
    supported: Boolean(deps.store),
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    setAccount(next: Account | null) {
      if (account?.userId === next?.userId && account?.epoch === next?.epoch)
        return;
      account = next;
      channelReady = null;
      update({
        phase: "idle",
        message: "",
        products: {},
        busy: false,
        syncing: false,
        requiresSync: false,
      });
    },
  };
}
