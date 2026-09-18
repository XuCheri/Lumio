import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const requireApi = createRequire(resolve(root, "services/api/package.json"));
const { PrismaClient } = requireApi("@prisma/client");
const { requireTestDatabaseUrl } = requireApi("./dist/testing/postgres.js");
const { createProfileFixture } = requireApi(
  "./dist/testing/profile-fixture.js",
);
const { createAssetLibraryFixture } = requireApi(
  "./dist/testing/asset-library-fixture.js",
);
const { AssetLibraryDetail, EntitlementLibraryItem, DrawLibraryPage } =
  requireApi("@lumio/shared");

/** Own lifecycle: only task-owned accounts and publications; no render jobs or delivery writes. */
export async function createNativeAssetLibraryFixture(apiBase, ownerUsername) {
  assert.equal(new URL(apiBase).hostname, "127.0.0.1");
  assert.match(ownerUsername, /^native-[a-f0-9]{8}-owner$/);
  const prisma = new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
  const accounts = [];
  let library, closing;
  const cleanup = () =>
    (closing ??= (async () => {
      const errors = [];
      try {
        await library?.cleanup();
      } catch (error) {
        errors.push(error);
      }
      for (const account of [...accounts].reverse()) {
        try {
          await account.cleanup();
        } catch (error) {
          errors.push(error);
        }
      }
      await prisma.$disconnect();
      if (errors.length)
        throw new AggregateError(errors, "Native asset library cleanup failed");
    })());
  try {
    accounts.push(await createProfileFixture("Native asset owner", 2000));
    accounts.push(await createProfileFixture("Native asset other"));
    const [a, b] = accounts,
      origin = "http://127.0.0.1:3412";
    const ownerLogin = await fetch(`${apiBase}/admin/auth/login`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        username: ownerUsername,
        password: "LumioAdminTest2026!",
      }),
    });
    assert.equal(
      ownerLogin.status,
      200,
      "Native asset fixture owner login failed",
    );
    const cookie = ownerLogin.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const ownerRequest = (path, init = {}) => {
      const headers = new Headers(init.headers);
      headers.set("cookie", cookie);
      return fetch(apiBase + path, { ...init, headers });
    };
    const userLogin = await fetch(`${apiBase}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: a.user.phone, password: a.password }),
    });
    assert.equal(
      userLogin.status,
      201,
      "Native asset fixture account login failed",
    );
    const session = await userLogin.json();
    assert.equal(session.user.id, a.user.id);
    assert.ok(
      typeof session.accessToken === "string" && session.accessToken.length > 0,
    );
    const userRequest = (path, init = {}) => {
      const headers = new Headers(init.headers);
      headers.set("authorization", `Bearer ${session.accessToken}`);
      return fetch(apiBase + path, { ...init, headers });
    };
    library = await createAssetLibraryFixture(prisma, {
      userId: a.user.id,
      ownerRequest,
      userRequest,
      origin,
      itemCount: 3,
      repeatCopies: 2,
      permissionScenarios: true,
    });
    const read = async (path) => {
      const response = await userRequest(path);
      assert.equal(response.status, 200, `Native asset fixture GET ${path}`);
      return response.json();
    };
    const primary = AssetLibraryDetail.parse(
      await read(`/me/asset-library/${library.primaryAssetId}?limit=100`),
    );
    const historical = AssetLibraryDetail.parse(
      await read(`/me/asset-library/${library.historicalAssetId}?limit=100`),
    );
    const expired = EntitlementLibraryItem.parse(
      await read(`/me/entitlement-library/${library.expiredEntitlementId}`),
    );
    const exhausted = EntitlementLibraryItem.parse(
      await read(`/me/entitlement-library/${library.exhaustedEntitlementId}`),
    );
    const draws = DrawLibraryPage.parse(
      await read("/me/draw-library?limit=100"),
    );
    const ticket = draws.items.find(
      (draw) => draw.chargedTickets > 0 && draw.chargedDiamonds === 0,
    );
    const diamond = draws.items.find(
      (draw) =>
        draw.chargedDiamonds > 0 &&
        draw.chargedTickets === 0 &&
        draw.results.length === 1,
    );
    assert.ok(ticket && diamond);
    assert.equal(historical.asset.pool.version, 1);
    assert.equal(
      historical.asset.pool.merchant.displayName,
      library.historical.merchantName,
    );
    assert.deepEqual(
      historical.asset.item.artists.map((artist) => artist.displayName),
      library.historical.artistNames,
    );
    assert.equal(expired.permissionState, "expired");
    assert.equal(exhausted.permissionState, "exhausted");
    const userIds = accounts.map((account) => account.user.id);
    const snapshot = async () => {
      const where = { userId: { in: userIds } },
        orderBy = { id: "asc" };
      return {
        wallets: await prisma.wallet.findMany({
          where,
          orderBy: { userId: "asc" },
        }),
        ledger: await prisma.ledgerEntry.findMany({ where, orderBy }),
        owned: await prisma.owned.findMany({ where, orderBy }),
        entitlements: await prisma.entitlement.findMany({ where, orderBy }),
        draws: await prisma.gachaDraw.findMany({
          where,
          orderBy,
          include: { results: { orderBy: { position: "asc" } } },
        }),
        progress: await prisma.userPoolProgress.findMany({ where, orderBy }),
        orders: await prisma.order.findMany({
          where,
          orderBy,
          include: { payment: true },
        }),
      };
    };
    const before = await snapshot();
    const accountData = (account) => ({
      id: account.user.id,
      phone: account.user.phone,
      password: account.password,
    });
    return {
      data: {
        apiBase,
        a: accountData(a),
        b: accountData(b),
        library: {
          stats: library.expectedStats,
          historical: historical.asset,
          primary: primary.asset,
          primaryEntitlement: primary.entitlements.items[0],
          expired,
          exhausted,
          ticket,
          diamond,
        },
      },
      async verifyAssetLibrary() {
        assert.deepEqual(
          await snapshot(),
          before,
          "Read-only native asset navigation changed account/asset/entitlement/draw/wallet/transaction data",
        );
        for (const preview of library.previews) {
          const response = await userRequest(preview.url.slice(4));
          assert.equal(response.status, 200);
          assert.match(
            response.headers.get("content-type") ?? "",
            /image\/webp/,
          );
          assert.equal(
            createHash("sha256")
              .update(Buffer.from(await response.arrayBuffer()))
              .digest("hex"),
            preview.sha256,
          );
        }
        return {
          accounts: userIds.length,
          assets: library.expectedStats.uniqueItems,
          entitlements: library.expectedStats.entitlementCount,
          draws: draws.total,
          watermarkedPreviews: library.previews.length,
          expired: expired.permissionState,
          exhausted: exhausted.permissionState,
          unchanged: true,
        };
      },
      cleanup,
    };
  } catch (error) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Native asset fixture setup/cleanup failed",
      );
    }
    throw error;
  }
}
