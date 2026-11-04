import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source =
  (
    await readFile(
      new URL("../../apps/website/assets/api.js", import.meta.url),
      "utf8",
    )
  ).replace(/^export /gm, "") +
  "\n;globalThis.client = { api, session, saveSession, clearSession };";
function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function response(status, body) {
  return { status, ok: status < 400, json: async () => body };
}
function harness(fetch) {
  const data = new Map();
  const events = [];
  const sandbox = {
    AbortController,
    Event,
    setTimeout,
    clearTimeout,
    fetch,
    sessionStorage: {
      getItem: (k) => data.get(k) || null,
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    },
    window: { dispatchEvent: (e) => events.push(e.type) },
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return { ...sandbox.client, events };
}
const A = { accessToken: "access-a", refreshToken: "refresh-a" };
const B = { accessToken: "access-b", refreshToken: "refresh-b" };

test("an old 401 never retries a mutation using a newly logged-in account", async () => {
  const delayed = deferred();
  const calls = [];
  const client = harness((path, options) => {
    calls.push({ path, token: options.headers.Authorization });
    return delayed.promise;
  });
  client.saveSession(A);
  const pending = client.api("/website/me/publications", {
    auth: true,
    method: "POST",
    body: { title: "A only" },
  });
  client.clearSession();
  client.saveSession(B);
  delayed.resolve(response(401, { message: "expired" }));
  await assert.rejects(pending, /会话已切换/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].token, "Bearer access-a");
  assert.equal(client.session().accessToken, B.accessToken);
  assert.deepEqual(client.events, []);
});

test("a late successful refresh does not overwrite or clear a new login", async () => {
  const started = deferred();
  const delayed = deferred();
  const calls = [];
  const client = harness((path) => {
    calls.push(path);
    if (path === "/api/auth/refresh") {
      started.resolve();
      return delayed.promise;
    }
    return Promise.resolve(response(401, {}));
  });
  client.saveSession(A);
  const pending = client.api("/auth/me", { auth: true });
  await started.promise;
  client.clearSession();
  client.saveSession(B);
  delayed.resolve(
    response(200, {
      accessToken: "rotated-a",
      refreshToken: "rotated-refresh-a",
    }),
  );
  await assert.rejects(pending, /会话已切换/);
  assert.equal(client.session().accessToken, B.accessToken);
  assert.equal(calls.length, 2);
  assert.deepEqual(client.events, []);
});

test("a late failed refresh does not log out a new login", async () => {
  const started = deferred();
  const delayed = deferred();
  const client = harness((path) => {
    if (path === "/api/auth/refresh") {
      started.resolve();
      return delayed.promise;
    }
    return Promise.resolve(response(401, {}));
  });
  client.saveSession(A);
  const pending = client.api("/auth/me", { auth: true });
  await started.promise;
  client.clearSession();
  client.saveSession(B);
  delayed.resolve(response(401, { message: "revoked" }));
  await assert.rejects(pending, /会话已切换/);
  assert.equal(client.session().refreshToken, B.refreshToken);
  assert.deepEqual(client.events, []);
});

test("concurrent 401 responses rotate the same session once and both retry", async () => {
  const gate = deferred();
  let refreshes = 0;
  const client = harness((path, options) => {
    if (path === "/api/auth/refresh") {
      refreshes++;
      return gate.promise;
    }
    return Promise.resolve(
      options.headers.Authorization === "Bearer rotated-a"
        ? response(200, { ok: true })
        : response(401, {}),
    );
  });
  client.saveSession(A);
  const one = client.api("/auth/me", { auth: true });
  const two = client.api("/website/me/publications", { auth: true });
  await new Promise((r) => setTimeout(r, 0));
  gate.resolve(
    response(200, {
      accessToken: "rotated-a",
      refreshToken: "rotated-refresh-a",
    }),
  );
  assert.equal((await one).ok, true);
  assert.equal((await two).ok, true);
  assert.equal(refreshes, 1);
  assert.equal(client.session().refreshToken, "rotated-refresh-a");
});

test("failed refresh of the active login clears credentials and emits expiry", async () => {
  const client = harness(async () => response(401, {}));
  client.saveSession(A);
  await assert.rejects(client.api("/auth/me", { auth: true }), /登录已失效/);
  assert.equal(client.session(), null);
  assert.deepEqual(client.events, ["lumio:session-expired"]);
});
