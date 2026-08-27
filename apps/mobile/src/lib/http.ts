import { appStorage } from "./storage";

/**
 * 后端 HTTP 接缝。设了 EXPO_PUBLIC_API_BASE 才走真实后端,否则各 api 方法回退 mock,
 * 保证无后端时 H5 预览照常可跑。token 本地持久化(刷新/重启后仍在)。
 */
export const API_BASE = process.env.EXPO_PUBLIC_API_BASE ?? "";
export const USE_REAL_API = API_BASE.length > 0;

const KEY = "lumio-auth-token";
let accessToken: string | null = null;
let refreshTokenValue: string | null = null;
let tokensHydrated = typeof localStorage !== "undefined";
let tokenHydrationPromise: Promise<void> | null = null;
let tokenVersion = 0;
const tokenListeners = new Set<() => void>();

function notifyTokenListeners(): void {
  tokenListeners.forEach((listener) => listener());
}

// Web 同步预热(localStorage);原生走 hydrateTokens()
if (typeof localStorage !== "undefined") {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const t = JSON.parse(raw) as { accessToken?: string; refreshToken?: string };
      accessToken = t.accessToken ?? null;
      refreshTokenValue = t.refreshToken ?? null;
    }
  } catch {
    /* ignore */
  }
}

/** 原生端启动时调用一次,从持久化存储恢复 token。 */
export async function hydrateTokens(): Promise<void> {
  if (tokensHydrated) return;
  if (tokenHydrationPromise) return tokenHydrationPromise;

  const versionAtStart = tokenVersion;
  tokenHydrationPromise = (async () => {
    try {
      const raw = await appStorage.getItem(KEY);
      // 登录/登出可能发生在异步存储读取期间，不能用旧值覆盖新状态。
      if (raw && tokenVersion === versionAtStart) {
        const t = JSON.parse(raw) as { accessToken?: string; refreshToken?: string };
        accessToken = t.accessToken ?? null;
        refreshTokenValue = t.refreshToken ?? null;
      }
    } catch {
      /* ignore */
    } finally {
      tokensHydrated = true;
      tokenHydrationPromise = null;
      notifyTokenListeners();
    }
  })();
  return tokenHydrationPromise;
}

export function setTokens(a: string, r: string): void {
  tokenVersion += 1;
  accessToken = a;
  refreshTokenValue = r;
  void appStorage.setItem(KEY, JSON.stringify({ accessToken: a, refreshToken: r }));
  notifyTokenListeners();
}

export function clearTokens(): void {
  tokenVersion += 1;
  accessToken = null;
  refreshTokenValue = null;
  void appStorage.removeItem(KEY);
  notifyTokenListeners();
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  return refreshTokenValue;
}

/** 账户查询在 native AsyncStorage 完成恢复前不得发送受保护请求。 */
export function hasHydratedTokens(): boolean {
  return tokensHydrated;
}

/** 订阅 token 恢复、登录和登出的状态变化，不暴露 token 内容。 */
export function subscribeTokenState(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

type HttpOpts = { method?: string; body?: unknown; auth?: boolean };

type TokenPair = { accessToken: string; refreshToken: string };

let refreshPromise: Promise<void> | null = null;

/**
 * 所有并发的 401 共用一次 refresh 请求，避免 refreshToken 被重复兑换。
 * refresh 自身不携带 auth，也不会进入 401 重试分支。
 */
function refreshAuthTokens(): Promise<void> {
  if (refreshPromise) return refreshPromise;

  const token = refreshTokenValue;
  if (!token) {
    clearTokens();
    return Promise.reject(new Error("登录已过期，请重新登录"));
  }

  refreshPromise = (async () => {
    try {
      const next = await request<TokenPair>(
        "/auth/refresh",
        { method: "POST", body: { refreshToken: token } },
        true,
      );
      setTokens(next.accessToken, next.refreshToken);
    } catch (error) {
      clearTokens();
      throw error;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(path: string, opts: HttpOpts, retried: boolean): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const requestAccessToken = opts.auth ? accessToken : null;
  if (requestAccessToken) headers.Authorization = `Bearer ${requestAccessToken}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as { message?: string | string[] };

  if (res.status === 401 && opts.auth && path !== "/auth/refresh") {
    if (!retried) {
      // 当前请求发出后若另一请求已完成刷新，直接使用新 token 重试即可。
      if (accessToken && requestAccessToken !== accessToken) {
        return request<T>(path, opts, true);
      }
      await refreshAuthTokens();
      return request<T>(path, opts, true);
    }
    clearTokens();
  }

  if (!res.ok) {
    const m = data.message;
    throw new Error(Array.isArray(m) ? (m[0] ?? "请求失败") : (m ?? `请求失败 (${res.status})`));
  }
  return data as T;
}

export async function http<T>(path: string, opts: HttpOpts = {}): Promise<T> {
  return request<T>(path, opts, false);
}
