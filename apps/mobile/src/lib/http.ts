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
  if (accessToken) return;
  try {
    const raw = await appStorage.getItem(KEY);
    if (raw) {
      const t = JSON.parse(raw) as { accessToken?: string; refreshToken?: string };
      accessToken = t.accessToken ?? null;
      refreshTokenValue = t.refreshToken ?? null;
    }
  } catch {
    /* ignore */
  }
}

export function setTokens(a: string, r: string): void {
  accessToken = a;
  refreshTokenValue = r;
  void appStorage.setItem(KEY, JSON.stringify({ accessToken: a, refreshToken: r }));
}

export function clearTokens(): void {
  accessToken = null;
  refreshTokenValue = null;
  void appStorage.removeItem(KEY);
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  return refreshTokenValue;
}

type HttpOpts = { method?: string; body?: unknown; auth?: boolean };

export async function http<T>(path: string, opts: HttpOpts = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as { message?: string | string[] };
  if (!res.ok) {
    const m = data.message;
    throw new Error(Array.isArray(m) ? (m[0] ?? "请求失败") : (m ?? `请求失败 (${res.status})`));
  }
  return data as T;
}
