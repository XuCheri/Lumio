import assert from "node:assert/strict";

/** A separate synthetic-account session for read-only test observations. */
export function createNativeObserver({
  apiBase,
  owner,
  accessToken: initialToken,
  request = fetch,
}) {
  assert.equal(new URL(apiBase).hostname, "127.0.0.1");
  assert.ok(owner.id && owner.phone && owner.password);
  assert.ok(typeof initialToken === "string" && initialToken.length > 0);
  let accessToken = initialToken;

  async function login() {
    const response = await request(`${apiBase}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: owner.phone, password: owner.password }),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(response.status, 201, "Native observer login failed");
    const session = await response.json();
    // Never install a response for a different account or share its refresh token.
    assert.ok(
      session?.user?.id === owner.id && session.user.phone === owner.phone,
      "Native observer login identity mismatch",
    );
    assert.ok(
      typeof session.accessToken === "string" && session.accessToken.length > 0,
      "Native observer login did not return an access token",
    );
    accessToken = session.accessToken;
  }

  return {
    async get(path) {
      assert.ok(path.startsWith("/") && !path.startsWith("//"));
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await request(`${apiBase}${path}`, {
          method: "GET",
          headers: { authorization: `Bearer ${accessToken}` },
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        if (response.status === 401 && attempt === 0) {
          await response.body?.cancel();
          await login();
          continue;
        }
        // A second 401, other HTTP errors and network failures stay failures.
        assert.equal(response.status, 200, "Native observer GET failed");
        return response;
      }
      throw new Error("Native observer exhausted its single retry");
    },
  };
}
