import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAuthClient,
  HttpError,
  SessionChangedError,
  type TokenPair,
} from "./auth-client";

const A = { accessToken: "access-a", refreshToken: "refresh-a" };
const A2 = { accessToken: "access-a2", refreshToken: "refresh-a2" };
const B = { accessToken: "access-b", refreshToken: "refresh-b" };
const KEY = "lumio-auth-token";
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const denied = () => json({ message: "Unauthorized" }, 401);
function setup(
  handler: (path: string, init: RequestInit) => Promise<Response> | Response,
  initial: TokenPair | null = A,
) {
  const values = new Map(initial ? [[KEY, JSON.stringify(initial)]] : []);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  const fetcher = vi.fn(
    async (url: string | URL | Request, init?: RequestInit) =>
      handler(String(url), init!),
  );
  const client = createAuthClient({ base: "", storage, fetch: fetcher });
  return { client, storage, values, fetcher };
}
const bearer = (init: RequestInit) =>
  new Headers(init.headers).get("Authorization");
afterEach(() => vi.useRealTimers());

describe("private material transport", () => {
  it("retries the same multipart body after token refresh without setting a JSON content type", async () => {
    const form = new FormData();
    form.append("file", new Blob(["image"]), "logo.png");
    let calls = 0;
    const { client } = setup((path, init) => {
      if (path === "/auth/refresh") return json(A2);
      expect(init.body).toBe(form);
      expect(new Headers(init.headers).has("content-type")).toBe(false);
      return ++calls === 1 ? denied() : json({ id: "material" });
    });
    expect(
      await client.request("/upload", {
        auth: true,
        method: "PUT",
        formData: form,
      }),
    ).toEqual({ id: "material" });
    expect(calls).toBe(2);
  });
  it("rejects a private image that finishes downloading after logout", async () => {
    const download = deferred<Response>();
    const { client } = setup(() => download.promise);
    await client.hydrate();
    const pending = client.request("/material", {
      auth: true,
      responseType: "blob",
    });
    await Promise.resolve();
    client.clear();
    const close = vi.fn();
    const response = new Response(
      new Blob(["private image"], { type: "image/webp" }),
    );
    const blob = Object.assign(await response.blob(), { close });
    response.blob = async () => blob;
    download.resolve(response);
    await expect(pending).rejects.toBeInstanceOf(SessionChangedError);
    expect(close).toHaveBeenCalledOnce();
  });
  it("keeps HTTP errors readable in binary requests", async () => {
    const { client } = setup(() => json({ message: "素材不存在" }, 404));
    await expect(
      client.request("/material", { auth: true, responseType: "blob" }),
    ).rejects.toMatchObject({ status: 404, message: "素材不存在" });
  });
});

describe("device session boundaries", () => {
  it.each([
    "{broken",
    JSON.stringify({ accessToken: "only-access" }),
    JSON.stringify({ accessToken: 12, refreshToken: "r" }),
  ])(
    "does not authenticate from incomplete/corrupt credentials: %s",
    async (raw) => {
      const { client, values } = setup(() => json({}));
      values.set(KEY, raw);
      await client.hydrate();
      expect(client.getAccessToken()).toBeNull();
      expect(client.isHydrated()).toBe(true);
    },
  );

  it("a delayed native storage read cannot undo logout", async () => {
    const read = deferred<string>();
    const client = createAuthClient({
      base: "",
      storage: { getItem: () => read.promise, setItem() {}, removeItem() {} },
    });
    const hydration = client.hydrate();
    await client.logout();
    read.resolve(JSON.stringify(A));
    await hydration;
    expect(client.getAccessToken()).toBeNull();
  });

  it("serializes native writes across login, logout and another login", async () => {
    const firstWrite = deferred<void>();
    let persisted: string | null = null;
    let writes = 0;
    const client = createAuthClient({
      base: "",
      storage: {
        getItem: () => null,
        async setItem(_key, value) {
          if (++writes === 1) await firstWrite.promise;
          persisted = value;
        },
        removeItem() {
          persisted = null;
        },
      },
      fetch: async (url) =>
        json(
          String(url).endsWith("logout")
            ? {}
            : String(url).endsWith("a")
              ? A
              : B,
        ),
    });
    await client.authenticate("/login-a", {});
    await client.logout();
    await client.authenticate("/login-b", {});
    firstWrite.resolve();
    await client.flushPersistence();
    expect(JSON.parse(persisted!)).toEqual(B);
  });

  it("reports failed persistence without losing the in-memory login and recovers on a later write", async () => {
    let fail = true;
    const client = createAuthClient({
      base: "",
      storage: {
        getItem: () => null,
        setItem() {
          if (fail) throw new Error("quota");
        },
        removeItem() {},
      },
      fetch: async () => json(A),
    });
    await client.authenticate("/login", {});
    await client.flushPersistence();
    expect(client.hasPersistenceError()).toBe(true);
    expect(client.getAccessToken()).toBe(A.accessToken);
    fail = false;
    await client.authenticate("/login", {});
    await client.flushPersistence();
    expect(client.hasPersistenceError()).toBe(false);
  });

  it("concurrent expired requests rotate once and retry with the same account", async () => {
    const rotating = deferred<Response>(),
      started = deferred<void>();
    const { client, fetcher } = setup((path, init) => {
      if (path === "/auth/refresh") {
        started.resolve();
        return rotating.promise;
      }
      return bearer(init) === `Bearer ${A.accessToken}`
        ? denied()
        : json({ account: "A" });
    });
    const requests = Array.from({ length: 8 }, () =>
      client.request("/account", { auth: true }),
    );
    await started.promise;
    rotating.resolve(json(A2));
    expect(await Promise.all(requests)).toEqual(
      Array.from({ length: 8 }, () => ({ account: "A" })),
    );
    expect(
      fetcher.mock.calls.filter(([path]) => path === "/auth/refresh"),
    ).toHaveLength(1);
    expect(client.getRefreshToken()).toBe(A2.refreshToken);
  });

  it("a late 401 after rotation uses the already refreshed token without rotating again", async () => {
    const late = deferred<Response>(),
      started = deferred<void>();
    const { client, fetcher } = setup((path, init) => {
      if (path === "/auth/refresh") return json(A2);
      if (bearer(init) !== `Bearer ${A.accessToken}`) return json({ ok: true });
      if (path === "/late") {
        started.resolve();
        return late.promise;
      }
      return denied();
    });
    const pending = client.request("/late", { auth: true });
    await started.promise;
    await client.request("/early", { auth: true });
    late.resolve(denied());
    await expect(pending).resolves.toEqual({ ok: true });
    expect(
      fetcher.mock.calls.filter(([path]) => path === "/auth/refresh"),
    ).toHaveLength(1);
  });

  it.each([200, 401])(
    "old protected PATCH response %i is discarded after switching account, never retried as B",
    async (status) => {
      const pending = deferred<Response>(),
        started = deferred<void>();
      const { client, fetcher } = setup((path) => {
        if (path === "/login") return json(B);
        started.resolve();
        return pending.promise;
      });
      const result = client
        .request("/auth/me", {
          auth: true,
          method: "PATCH",
          body: { nickname: "for A only" },
        })
        .catch((e) => e);
      await started.promise;
      await client.authenticate("/login", {});
      pending.resolve(json({}, status));
      expect(await result).toBeInstanceOf(SessionChangedError);
      const writes = fetcher.mock.calls.filter(([path]) => path === "/auth/me");
      expect(writes).toHaveLength(1);
      expect(bearer(writes[0][1]!)).toBe(`Bearer ${A.accessToken}`);
      expect(client.getAccessToken()).toBe(B.accessToken);
    },
  );

  it.each([false, true])(
    "late refresh success cannot restore logout or overwrite a newer login (new login: %s)",
    async (newLogin) => {
      const pending = deferred<Response>(),
        started = deferred<void>(),
        revoked = deferred<void>();
      const { client, values } = setup((path, init) => {
        if (path === "/auth/refresh") {
          started.resolve();
          return pending.promise;
        }
        if (path === "/auth/logout") {
          if (JSON.parse(String(init.body)).refreshToken === A2.refreshToken)
            revoked.resolve();
          return json({});
        }
        if (path === "/login") return json(B);
        return denied();
      });
      const result = client.request("/account", { auth: true }).catch((e) => e);
      await started.promise;
      await client.logout();
      if (newLogin) await client.authenticate("/login", {});
      pending.resolve(json(A2));
      expect(await result).toBeInstanceOf(SessionChangedError);
      await revoked.promise;
      await client.flushPersistence();
      expect(client.getAccessToken()).toBe(newLogin ? B.accessToken : null);
      expect(values.get(KEY)).toBe(newLogin ? JSON.stringify(B) : undefined);
    },
  );

  it("late refresh rejection cannot clear a newer login", async () => {
    const pending = deferred<Response>(),
      started = deferred<void>();
    const { client } = setup((path) => {
      if (path === "/auth/refresh") {
        started.resolve();
        return pending.promise;
      }
      if (path === "/login") return json(B);
      if (path === "/auth/logout") return json({});
      return denied();
    });
    const result = client.request("/account", { auth: true }).catch((e) => e);
    await started.promise;
    await client.logout();
    await client.authenticate("/login", {});
    pending.resolve(denied());
    expect(await result).toBeInstanceOf(SessionChangedError);
    expect(client.getAccessToken()).toBe(B.accessToken);
  });

  it("logout clears immediately and its delayed response cannot log out B", async () => {
    const pending = deferred<Response>();
    const { client } = setup((path) =>
      path === "/auth/logout" ? pending.promise : json(B),
    );
    await client.hydrate();
    const logout = client.logout();
    expect(client.getAccessToken()).toBeNull();
    await client.authenticate("/login", {});
    pending.resolve(json({}));
    await logout;
    expect(client.getAccessToken()).toBe(B.accessToken);
  });

  it.each(["cancel", "newer-login"])(
    "discards a successful login after %s and revokes its unused refresh token",
    async (action) => {
      const pending = deferred<Response>(),
        started = deferred<void>(),
        revoked = deferred<void>();
      const { client } = setup((path, init) => {
        if (path === "/login-a") {
          started.resolve();
          return pending.promise;
        }
        if (path === "/auth/logout") {
          expect(JSON.parse(String(init.body)).refreshToken).toBe(
            A.refreshToken,
          );
          revoked.resolve();
          return json({});
        }
        return json(B);
      }, null);
      const result = client.authenticate("/login-a", {}).catch((e) => e);
      await started.promise;
      if (action === "cancel") client.cancelAuthentication();
      else await client.authenticate("/login-b", {});
      pending.resolve(json(A));
      expect(await result).toBeInstanceOf(SessionChangedError);
      await revoked.promise;
      expect(client.getAccessToken()).toBe(
        action === "cancel" ? null : B.accessToken,
      );
    },
  );

  it.each(["network", "html-502"])(
    "refresh %s keeps credentials for retry",
    async (kind) => {
      const { client } = setup((path) => {
        if (path !== "/auth/refresh") return denied();
        if (kind === "network") throw new TypeError("Failed to fetch");
        return new Response("<h1>Bad gateway</h1>", { status: 502 });
      });
      const invalidated = vi.fn();
      client.onInvalidated(invalidated);
      await expect(client.request("/account", { auth: true })).rejects.toThrow(
        kind === "network" ? "网络连接失败" : "服务暂时不可用 (502)",
      );
      expect(client.getRefreshToken()).toBe(A.refreshToken);
      expect(invalidated).not.toHaveBeenCalled();
    },
  );

  it("a definite refresh rejection clears identity once", async () => {
    const { client } = setup(() => denied());
    const invalidated = vi.fn();
    client.onInvalidated(invalidated);
    await expect(
      client.request("/account", { auth: true }),
    ).rejects.toBeInstanceOf(HttpError);
    expect(client.getAccessToken()).toBeNull();
    expect(invalidated).toHaveBeenCalledTimes(1);
    expect(invalidated).toHaveBeenCalledWith("登录已过期，请重新登录");
  });

  it("a still-rejected refreshed request does not loop", async () => {
    const { client, fetcher } = setup((path) =>
      path === "/auth/refresh" ? json(A2) : denied(),
    );
    await expect(
      client.request("/account", { auth: true }),
    ).rejects.toBeInstanceOf(HttpError);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(client.getAccessToken()).toBeNull();
  });

  it("aborts timed-out requests and releases the timer", async () => {
    vi.useFakeTimers();
    const client = createAuthClient({
      base: "",
      timeoutMs: 30,
      storage: { getItem: () => null, setItem() {}, removeItem() {} },
      fetch: async (_url, init) =>
        new Promise((_yes, no) =>
          init?.signal?.addEventListener("abort", () =>
            no(new Error("aborted")),
          ),
        ),
    });
    const result = client.request("/public").catch((e) => e);
    await vi.advanceTimersByTimeAsync(30);
    expect(await result).toBeInstanceOf(Error);
    expect(((await result) as Error).message).toBe("请求超时，请稍后重试");
    expect(vi.getTimerCount()).toBe(0);
  });
});
