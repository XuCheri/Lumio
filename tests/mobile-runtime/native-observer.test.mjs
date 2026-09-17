import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createNativeObserver } from "../native/observer.mjs";

const owner = {
  id: "synthetic-owner",
  phone: "13900000000",
  password: "fixture-password",
};
const profile = { id: owner.id, phone: owner.phone };
const json = (status, body = {}) =>
  new Response(JSON.stringify(body), { status });
const login = (user = profile) =>
  json(201, {
    user,
    accessToken: "new-observer",
    refreshToken: "deliberately-unused",
  });

function setup(...responses) {
  const calls = [];
  const observer = createNativeObserver({
    apiBase: "http://127.0.0.1:3411/api",
    owner,
    accessToken: "old-observer",
    request: async (url, options) => {
      calls.push({ url, ...options });
      const response = responses.shift();
      if (response instanceof Error) throw response;
      assert.ok(response, "Unexpected extra observer request");
      return response;
    },
  });
  return { observer, calls };
}

test("valid native observer performs only a read", async () => {
  const { observer, calls } = setup(json(200, { items: [] }));
  assert.deepEqual(await (await observer.get("/me/watermark/renders")).json(), {
    items: [],
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].headers.authorization, "Bearer old-observer");
});

test("native observer reauthenticates once on 401 and keeps the new token for later reads", async () => {
  const { observer, calls } = setup(
    json(401),
    login(),
    json(200, { items: [] }),
    json(200),
  );
  await observer.get("/me/watermark/renders");
  await observer.get("/me/watermark/renders/owned-job/content");
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "POST", "GET", "GET"],
  );
  assert.equal(calls[1].url, "http://127.0.0.1:3411/api/auth/login");
  assert.deepEqual(JSON.parse(calls[1].body), {
    phone: owner.phone,
    password: owner.password,
  });
  assert.equal(calls[2].url, calls[0].url);
  assert.equal(calls[2].headers.authorization, "Bearer new-observer");
  assert.equal(calls[3].headers.authorization, "Bearer new-observer");
  assert.ok(calls.every((call) => !call.url.includes("/refresh")));
});

for (const status of [403, 404, 429, 503]) {
  test(`native observer never retries or logs in for HTTP ${status}`, async () => {
    const { observer, calls } = setup(json(status));
    await assert.rejects(
      observer.get("/me/watermark/renders"),
      /Native observer GET failed/,
    );
    assert.equal(calls.length, 1);
  });
}

test("native observer rejects a second 401 without another login", async () => {
  const { observer, calls } = setup(json(401), login(), json(401));
  await assert.rejects(
    observer.get("/me/watermark/renders"),
    /Native observer GET failed/,
  );
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "POST", "GET"],
  );
});

test("native observer rejects a different login subject or phone before retrying", async () => {
  for (const patch of [{ id: "different-user" }, { phone: "13900000001" }]) {
    const { observer, calls } = setup(
      json(401),
      login({ ...profile, ...patch }),
    );
    await assert.rejects(
      observer.get("/me/watermark/renders"),
      /identity mismatch/,
    );
    assert.equal(calls.length, 2);
  }
});

test("native observer rejects login failure and missing tokens without retrying the read", async () => {
  for (const response of [json(429), json(201, { user: profile })]) {
    const { observer, calls } = setup(json(401), response);
    await assert.rejects(
      observer.get("/me/watermark/renders"),
      /Native observer login/,
    );
    assert.equal(calls.length, 2);
  }
});

test("native observer does not retry network failures", async () => {
  const error = new Error("synthetic network timeout");
  const { observer, calls } = setup(error);
  await assert.rejects(
    observer.get("/me/watermark/renders"),
    (cause) => cause === error,
  );
  assert.equal(calls.length, 1);
});

test("Python native observer passes its independent retry and identity unit suite", () => {
  const result = spawnSync(
    "python3",
    [
      fileURLToPath(
        new URL("../native/test_observer_http.py", import.meta.url),
      ),
    ],
    {
      encoding: "utf8",
      timeout: 15_000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Ran 7 tests/);
});
