/**
 * 后台 API client(经 next.config rewrites 代理到 NestJS)。
 * 契约后续由 @nestjs/swagger 生成的 OpenAPI 补全类型。
 */
const BASE = "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

export const adminApi = {
  health: () => request<{ status: string; db: string; time: string }>("/health"),
};
