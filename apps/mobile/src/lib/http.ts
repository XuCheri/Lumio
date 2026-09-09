import { authStorage } from "./storage";
import { createAuthClient } from "./auth-client";
import { normalizeApiMedia } from "./api-media";
import type { HttpOpts } from "./auth-client";

export const API_BASE = process.env.EXPO_PUBLIC_API_BASE ?? "";
export const USE_REAL_API = API_BASE.length > 0;
export const authClient = createAuthClient({
  base: API_BASE,
  storage: authStorage,
});
export async function http<T>(path: string, opts: HttpOpts = {}): Promise<T> {
  return normalizeApiMedia(await authClient.request<T>(path, opts), API_BASE);
}
export const hydrateTokens = authClient.hydrate;
export const clearTokens = authClient.clear;
export const getAccessToken = authClient.getAccessToken;
export const getRefreshToken = authClient.getRefreshToken;
export const hasHydratedTokens = authClient.isHydrated;
export const subscribeTokenState = authClient.subscribe;
