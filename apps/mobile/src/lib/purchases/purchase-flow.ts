import type { CommerceSku, CommerceStatus, OrderView } from "@lumio/shared";

export type StoreProduct = {
  id: string;
  price: number | null;
  displayPrice: string;
  currency: string;
  type: string;
};
export type StorePurchase = {
  transactionId: string;
  productId: string;
  appAccountToken: string | null;
  state: "pending" | "purchased" | "unknown";
};
export type StoreFailure = { code: string; productId?: string | null };
export interface AppleStore {
  connect(
    onPurchase: (p: StorePurchase) => void,
    onError: (e: StoreFailure) => void,
  ): Promise<void>;
  products(ids: string[]): Promise<StoreProduct[]>;
  buy(productId: string, token: string): Promise<void>;
  pending(): Promise<StorePurchase[]>;
  sync(): Promise<void>;
  finish(purchase: StorePurchase): Promise<void>;
}
export type PurchaseState = {
  phase:
    | "idle"
    | "loading"
    | "ready"
    | "purchasing"
    | "pending"
    | "verifying"
    | "success"
    | "error";
  message: string;
  products: Record<string, StoreProduct>;
  busy: boolean;
  syncing: boolean;
  requiresSync: boolean;
};
type Account = { userId: string; epoch: number };
class AccountChanged extends Error {}

/** App-wide flow: route changes do not drop StoreKit listeners or unfinished purchases. */
export function createPurchaseFlow(deps: {
  store: AppleStore | null;
  catalog(): Promise<CommerceSku[]>;
  status(): Promise<CommerceStatus>;
  create(skuId: string): Promise<OrderView>;
  confirm(token: string, transactionId: string): Promise<OrderView>;
  delivered(userId: string): void;
  isCurrent(account: Account): boolean;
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
  let connecting: Promise<void> | null = null;
  let preparing: { account: Account; promise: Promise<void> } | null = null;
  let recovering: { account: Account; promise: Promise<void> } | null = null;
  let buying = false;
  let nativeSheet = false;
  let currentToken: string | null = null;
  const processing = new Map<string, Promise<boolean>>();
  const unconfirmed = new Set<string>();
  const finished = new Set<string>();
  const listeners = new Set<() => void>();
  const hasUnconfirmed = () =>
    Boolean(
      account &&
      [...unconfirmed].some((key) => key.startsWith(`${account!.userId}:`)),
    );
  const update = (change: Partial<PurchaseState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const check = (scope: Account) => {
    if (scope !== account || !deps.isCurrent(scope)) throw new AccountChanged();
  };
  const failure = (scope: Account, message: string) => {
    if (scope === account && deps.isCurrent(scope))
      update({ phase: "error", message, busy: false });
  };
  const updateSyncing = () =>
    update({
      syncing: Boolean(
        account &&
        (recovering?.account === account ||
          [...processing.keys()].some((key) =>
            key.startsWith(`${account!.userId}:${account!.epoch}:`),
          )),
      ),
    });
  async function receive(purchase: StorePurchase): Promise<boolean> {
    const scope = account;
    if (
      !scope ||
      !deps.isCurrent(scope) ||
      !deps.store ||
      finished.has(purchase.transactionId)
    )
      return false;
    if (purchase.state !== "purchased") {
      if (purchase.appAccountToken && purchase.appAccountToken === currentToken)
        update({
          phase: "pending",
          busy: false,
          message: "付款仍在处理中，请稍后同步购买记录。",
        });
      return false;
    }
    if (
      !/^\d{1,128}$/.test(purchase.transactionId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        purchase.appAccountToken ?? "",
      )
    ) {
      failure(scope, "购买记录缺少有效绑定，请联系客服核对，勿重复付款。");
      return false;
    }
    const token = purchase.appAccountToken!;
    const concernsCurrentPurchase = () =>
      !currentToken || currentToken.toLowerCase() === token.toLowerCase();
    const key = `${scope.userId}:${scope.epoch}:${purchase.transactionId}`;
    const unresolvedKey = `${scope.userId}:${purchase.transactionId}`;
    const existing = processing.get(key);
    if (existing) return existing;
    const job = (async () => {
      try {
        const order = await deps.confirm(token, purchase.transactionId);
        check(scope);
        if (
          order.status !== "fulfilled" ||
          order.channel !== "apple_iap" ||
          order.appleProductId !== purchase.productId ||
          order.appAccountToken?.toLowerCase() !== token.toLowerCase()
        )
          throw new Error("unconfirmed delivery");
        deps.delivered(scope.userId);
        if (concernsCurrentPurchase())
          update({
            phase: "verifying",
            busy: true,
            message: "已到账，正在同步购买记录…",
          });
        await deps.store!.finish(purchase);
        check(scope);
        finished.add(purchase.transactionId);
        unconfirmed.delete(unresolvedKey);
        if (concernsCurrentPurchase()) {
          currentToken = null;
          const unresolved = hasUnconfirmed();
          update({
            phase: unresolved ? "error" : "success",
            busy: false,
            requiresSync: unresolved,
            message: unresolved
              ? "部分购买尚未确认，请同步购买记录，勿重复付款。"
              : "购买成功，账户权益已更新。",
          });
        }
        return true;
      } catch (error) {
        if (
          error instanceof AccountChanged ||
          scope !== account ||
          !deps.isCurrent(scope)
        )
          return false;
        // StoreKit's queue belongs to the Apple account, possibly used by several App accounts.
        // A different App user's purchase must remain unfinished for its rightful owner.
        if ((error as { status?: number })?.status === 404) {
          unconfirmed.delete(unresolvedKey);
          return false;
        }
        unconfirmed.add(unresolvedKey);
        if (concernsCurrentPurchase()) {
          update({ requiresSync: true });
          failure(scope, "暂时无法完成购买确认，请同步购买记录，勿重复付款。");
        }
        return false;
      } finally {
        processing.delete(key);
        updateSyncing();
      }
    })();
    processing.set(key, job);
    updateSyncing();
    return job;
  }
  async function connect() {
    if (!deps.store) throw new Error("unsupported platform");
    if (!connecting) {
      connecting = deps.store
        .connect(
          (purchase) => {
            void receive(purchase);
          },
          (error) => {
            if (!account || !deps.isCurrent(account) || !currentToken) return;
            if (error.code === "user-cancelled") {
              currentToken = null;
              update({
                phase: "ready",
                busy: false,
                requiresSync: hasUnconfirmed(),
                message: "已取消付款。",
              });
            } else if (
              error.code === "deferred-payment" ||
              error.code === "pending"
            ) {
              update({
                phase: "pending",
                busy: false,
                message: "等待付款批准，请稍后同步购买记录。",
              });
            } else {
              update({
                phase: "error",
                busy: false,
                message: "付款未完成，可先同步购买记录再重试。",
              });
            }
          },
        )
        .catch((error) => {
          connecting = null;
          throw error;
        });
    }
    await connecting;
  }
  async function recoverQueue(manual: boolean) {
    const scope = account;
    if (!scope || !deps.isCurrent(scope) || !deps.store) return;
    try {
      await connect();
      check(scope);
      if (manual) {
        await deps.store.sync();
        check(scope);
      }
      const purchases = await deps.store.pending();
      check(scope);
      for (const purchase of purchases) {
        check(scope);
        await receive(purchase);
      }
      check(scope);
      deps.delivered(scope.userId);
      if (!currentToken && !hasUnconfirmed() && purchases.length === 0)
        update({ requiresSync: false });
      if (manual && !["error", "success", "pending"].includes(state.phase))
        update({ message: "购买记录已同步，账户权益以到账记录为准。" });
    } catch (error) {
      if (
        !(error instanceof AccountChanged) &&
        scope === account &&
        deps.isCurrent(scope)
      ) {
        update({ requiresSync: true });
        failure(scope, "购买记录同步失败，请稍后重试。");
      }
    }
  }
  function recover(manual = false): Promise<void> {
    const scope = account;
    if (!scope || !deps.isCurrent(scope) || !deps.store)
      return Promise.resolve();
    if (recovering?.account === scope) return recovering.promise;
    const promise = recoverQueue(manual).finally(() => {
      if (recovering?.account === scope) recovering = null;
      updateSyncing();
    });
    recovering = { account: scope, promise };
    updateSyncing();
    return promise;
  }
  async function prepare() {
    const scope = account;
    if (!scope || !deps.isCurrent(scope) || !deps.store) return;
    if (buying || nativeSheet || state.syncing) return;
    if (preparing?.account === scope) return preparing.promise;
    const job = (async () => {
      update({
        phase: "loading",
        busy: true,
        message: "正在读取 App Store 商品…",
      });
      try {
        await connect();
        check(scope);
        const [catalog, status] = await Promise.all([
          deps.catalog(),
          deps.status(),
        ]);
        check(scope);
        if (
          !status.channels.some(
            (channel) => channel.channel === "apple_iap" && channel.ready,
          )
        )
          throw new Error("channel unavailable");
        const products = await deps.store!.products(
          catalog.map((sku) => sku.appleProductId),
        );
        check(scope);
        const available: Record<string, StoreProduct> = {};
        for (const sku of catalog) {
          const product = products.find((p) => p.id === sku.appleProductId);
          const kind =
            sku.kind === "topup" ? "consumable" : "non-renewing-subscription";
          if (
            product?.currency === "CNY" &&
            product.price === sku.amountCny &&
            product.displayPrice &&
            product.type === kind
          )
            available[sku.skuId] = product;
        }
        update({
          products: available,
          busy: false,
          phase: "ready",
          message: Object.keys(available).length ? "" : "当前暂无可购买商品。",
        });
      } catch (error) {
        if (
          !(error instanceof AccountChanged) &&
          scope === account &&
          deps.isCurrent(scope)
        ) {
          update({ products: {} });
          failure(scope, "暂时无法读取可购买商品，请稍后重试。");
        }
      }
      if (scope === account) await recover();
    })().finally(() => {
      if (preparing?.account === scope) preparing = null;
    });
    preparing = { account: scope, promise: job };
    return job;
  }
  async function buy(skuId: string) {
    const scope = account;
    const product = state.products[skuId];
    if (
      !scope ||
      !deps.isCurrent(scope) ||
      !deps.store ||
      !product ||
      buying ||
      nativeSheet ||
      state.busy ||
      state.syncing ||
      preparing?.account === scope ||
      state.requiresSync
    )
      return;
    buying = true;
    update({ phase: "purchasing", busy: true, message: "正在准备付款…" });
    try {
      const order = await deps.create(skuId);
      check(scope);
      if (
        !order.appAccountToken ||
        order.channel !== "apple_iap" ||
        order.status !== "pending" ||
        order.appleProductId !== product.id ||
        order.amountCny !== product.price
      )
        throw new Error("order changed");
      currentToken = order.appAccountToken;
      update({ requiresSync: true });
      nativeSheet = true;
      await deps.store.buy(product.id, order.appAccountToken);
      check(scope);
      if (state.phase === "purchasing")
        update({
          phase: "pending",
          busy: false,
          message: "正在确认付款结果，可同步购买记录。",
        });
    } catch (error) {
      if (!(error instanceof AccountChanged) && state.phase === "purchasing")
        failure(scope, "付款未完成，请先同步购买记录后重试。");
    } finally {
      buying = false;
      nativeSheet = false;
    }
  }
  return {
    prepare,
    buy,
    recover,
    supported: Boolean(deps.store),
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setAccount(next: Account | null) {
      if (next?.userId === account?.userId && next?.epoch === account?.epoch)
        return;
      account = next;
      currentToken = null;
      update({
        phase: "idle",
        products: {},
        message: "",
        busy: false,
        syncing: false,
        requiresSync: hasUnconfirmed(),
      });
    },
  };
}
