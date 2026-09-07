import type {
  AdminAccountView,
  AdminDashboard,
  AdminLoginInput,
  AdminProfile,
} from "@lumio/shared";

export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/admin${path}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string | string[];
    };
    if (response.status === 401 && typeof window !== "undefined")
      window.dispatchEvent(new Event("lumio-admin-unauthorized"));
    throw new AdminApiError(
      response.status,
      Array.isArray(body.message)
        ? body.message.join("；")
        : body.message || "请求失败，请稍后重试",
    );
  }
  return response.json() as Promise<T>;
}

export const adminApi = {
  login: (input: AdminLoginInput) =>
    request<AdminProfile>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  me: (signal?: AbortSignal) => request<AdminProfile>("/auth/me", { signal }),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),
  dashboard: () => request<AdminDashboard>("/dashboard"),
  accounts: () => request<AdminAccountView[]>("/accounts"),
};
