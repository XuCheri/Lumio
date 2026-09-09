import { readResponseBlob } from "./response-blob";

/** Platform-independent HTTP/session state machine. Credentials never cross a login boundary. */
export type TokenPair = { accessToken: string; refreshToken: string };
type Storage = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
};
export type HttpOpts = {
  method?: string;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
  /** Browser/native FormData supplies its own multipart boundary. */
  formData?: FormData;
  responseType?: "json" | "blob";
};
export class SessionChangedError extends Error {
  constructor() {
    super("登录状态已变化，请重新操作");
    this.name = "SessionChangedError";
  }
}
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
const KEY = "lumio-auth-token";
function tokenPair(value: unknown): TokenPair | null {
  if (!value || typeof value !== "object") return null;
  const pair = value as TokenPair;
  return typeof pair.accessToken === "string" &&
    pair.accessToken.length > 0 &&
    typeof pair.refreshToken === "string" &&
    pair.refreshToken.length > 0
    ? { accessToken: pair.accessToken, refreshToken: pair.refreshToken }
    : null;
}

export function createAuthClient(options: {
  base: string;
  storage: Storage;
  fetch?: typeof fetch;
  timeoutMs?: number;
}) {
  const transport = options.fetch ?? globalThis.fetch;
  let pair: TokenPair | null = null;
  let epoch = 0;
  let attempt = 0;
  let hydrated = false;
  let hydration: Promise<void> | null = null;
  let persistence: Promise<unknown> = Promise.resolve();
  let persistenceError = false;
  let refreshing: { epoch: number; promise: Promise<void> } | null = null;
  const listeners = new Set<() => void>();
  const invalidations = new Set<(message: string) => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const assertCurrent = (scope: number) => {
    if (scope !== epoch) throw new SessionChangedError();
  };
  const persist = () => {
    const value = pair ? JSON.stringify(pair) : null;
    // AsyncStorage writes remain ordered; an earlier write cannot restore a logged-out session.
    persistence = persistence
      .then(() =>
        value === null
          ? options.storage.removeItem(KEY)
          : options.storage.setItem(KEY, value),
      )
      .then(() => {
        persistenceError = false;
        notify();
      })
      .catch(() => {
        persistenceError = true;
        notify();
      });
  };
  const clear = (message = "") => {
    epoch++;
    attempt++;
    pair = null;
    hydrated = true;
    persist();
    notify();
    invalidations.forEach((listener) => listener(message));
  };
  const hydrate = (): Promise<void> => {
    if (hydrated) return Promise.resolve();
    if (hydration) return hydration;
    const scope = epoch;
    hydration = (async () => {
      try {
        const raw = await options.storage.getItem(KEY);
        if (scope === epoch && raw) pair = tokenPair(JSON.parse(raw));
      } catch {
        if (scope === epoch) pair = null;
      } finally {
        hydrated = true;
        hydration = null;
        notify();
      }
    })();
    return hydration;
  };
  async function send<T>(
    path: string,
    opts: HttpOpts,
    access?: string,
  ): Promise<T> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    opts.signal?.addEventListener("abort", abort, { once: true });
    if (opts.signal?.aborted) controller.abort();
    const timer = setTimeout(abort, options.timeoutMs ?? 20000);
    try {
      const response = await transport(`${options.base}${path}`, {
        method: opts.method ?? "GET",
        headers: {
          ...(!opts.formData ? { "Content-Type": "application/json" } : {}),
          ...(access ? { Authorization: `Bearer ${access}` } : {}),
        },
        body:
          opts.formData ??
          (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
        signal: controller.signal,
      });
      if (response.ok && opts.responseType === "blob")
        return (await readResponseBlob(response)) as T;
      const text = await response.text();
      let data: unknown;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new HttpError(
          response.ok
            ? "服务器返回了无效数据，请重试"
            : `服务暂时不可用 (${response.status})`,
          response.status,
        );
      }
      if (!response.ok) {
        const message =
          data && typeof data === "object" && "message" in data
            ? data.message
            : null;
        throw new HttpError(
          typeof message === "string"
            ? message
            : Array.isArray(message) && typeof message[0] === "string"
              ? message[0]
              : `请求失败 (${response.status})`,
          response.status,
        );
      }
      return data as T;
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error(
          opts.signal?.aborted ? "请求已取消" : "请求超时，请稍后重试",
        );
      if (error instanceof TypeError)
        throw new Error("网络连接失败，请稍后重试");
      throw error;
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", abort);
    }
  }
  const revoke = async (refreshToken: string) => {
    try {
      await send("/auth/logout", { method: "POST", body: { refreshToken } });
    } catch {
      /* Local logout is immediate, including when offline. */
    }
  };
  function refresh(scope: number): Promise<void> {
    assertCurrent(scope);
    if (refreshing?.epoch === scope) return refreshing.promise;
    const token = pair?.refreshToken;
    if (!token) {
      clear("登录已过期，请重新登录");
      return Promise.reject(new HttpError("登录已过期，请重新登录", 401));
    }
    const job = { epoch: scope, promise: Promise.resolve() };
    job.promise = (async () => {
      try {
        const result = await send<unknown>("/auth/refresh", {
          method: "POST",
          body: { refreshToken: token },
        });
        const next = tokenPair(result);
        if (scope !== epoch) {
          if (next) void revoke(next.refreshToken);
          throw new SessionChangedError();
        }
        if (!next) throw new HttpError("登录信息无效，请重新登录", 401);
        pair = next;
        persist();
        notify();
      } catch (error) {
        assertCurrent(scope);
        // Connectivity/5xx errors do not erase a potentially valid login. A definite rejection does.
        if (error instanceof HttpError && error.status === 401)
          clear("登录已过期，请重新登录");
        throw error;
      } finally {
        if (refreshing === job) refreshing = null;
      }
    })();
    refreshing = job;
    return job.promise;
  }
  async function request<T>(path: string, opts: HttpOpts = {}): Promise<T> {
    if (!opts.auth) return send<T>(path, opts);
    const scope = epoch;
    await hydrate();
    assertCurrent(scope);
    const run = async (retried: boolean): Promise<T> => {
      assertCurrent(scope);
      const access = pair?.accessToken;
      if (!access) {
        clear("登录已过期，请重新登录");
        throw new HttpError("登录已过期，请重新登录", 401);
      }
      try {
        const data = await send<T>(path, opts, access);
        if (scope !== epoch && opts.responseType === "blob")
          (data as { close?: () => void })?.close?.();
        assertCurrent(scope);
        return data;
      } catch (error) {
        assertCurrent(scope);
        if (error instanceof HttpError && error.status === 401) {
          if (retried) {
            clear("登录已过期，请重新登录");
            throw error;
          }
          if (pair?.accessToken === access) await refresh(scope);
          assertCurrent(scope);
          return run(true);
        }
        throw error;
      }
    };
    return run(false);
  }
  async function authenticate<T extends TokenPair>(
    path: string,
    body: unknown,
  ): Promise<T> {
    const scope = epoch,
      ticket = ++attempt;
    await hydrate();
    assertCurrent(scope);
    if (ticket !== attempt) throw new SessionChangedError();
    const result = await send<T>(path, { method: "POST", body });
    const next = tokenPair(result);
    if (scope !== epoch || ticket !== attempt) {
      if (next) void revoke(next.refreshToken);
      throw new SessionChangedError();
    }
    if (!next) throw new Error("登录信息无效，请重试");
    epoch++;
    pair = next;
    hydrated = true;
    persist();
    notify();
    return result;
  }
  return {
    request,
    authenticate,
    hydrate,
    clear,
    cancelAuthentication: () => {
      attempt++;
    },
    async logout() {
      const token = pair?.refreshToken;
      clear();
      if (token) await revoke(token);
    },
    getAccessToken: () => pair?.accessToken ?? null,
    getRefreshToken: () => pair?.refreshToken ?? null,
    isHydrated: () => hydrated,
    getEpoch: () => epoch,
    hasPersistenceError: () => persistenceError,
    flushPersistence: () => persistence,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onInvalidated(listener: (message: string) => void) {
      invalidations.add(listener);
      return () => {
        invalidations.delete(listener);
      };
    },
  };
}
