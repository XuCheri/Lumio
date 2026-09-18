import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Prisma, PrismaClient, type User } from "@prisma/client";
import {
  AssetLibraryPage,
  AssetLibraryDetail,
  EntitlementLibraryPage,
  EntitlementLibraryItem,
  DrawLibraryPage,
  DrawLibraryItem,
  DrawHistoryPage,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { PrismaService } from "../prisma/prisma.service";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  createAdminFixture,
  ADMIN_TEST_PASSWORD,
} from "../testing/admin-fixture";
import { createAssetLibraryFixture } from "../testing/asset-library-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";

test(
  "PostgreSQL + HTTP + MinIO: personal asset, entitlement and draw archives",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 240_000,
  },
  async (t) => {
    const store = await createObjectStoreFixture();
    const priorEnvironment = Object.fromEntries(
      Object.keys(store.env).map((key) => [key, process.env[key]]),
    );
    Object.assign(process.env, store.env);
    const prisma = new PrismaClient();
    const users: User[] = [];
    let app: INestApplication | undefined;
    let admins: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
    let fixture:
      | Awaited<ReturnType<typeof createAssetLibraryFixture>>
      | undefined;
    t.after(async () => {
      try {
        await app?.close();
        // Synthetic B can draw the same published fixture item. Remove its records before the fixture's products.
        if (users[1]) {
          const userId = users[1].id;
          await prisma.entitlement.deleteMany({ where: { userId } });
          await prisma.entitlement.updateMany({
            where: { sourceDrawResult: { draw: { userId } } },
            data: { sourceDrawResultId: null },
          });
          await prisma.gachaDrawResult.deleteMany({
            where: { draw: { userId } },
          });
          await prisma.gachaDraw.deleteMany({ where: { userId } });
          await prisma.owned.deleteMany({ where: { userId } });
          await prisma.userPoolProgress.deleteMany({ where: { userId } });
          await prisma.ledgerEntry.deleteMany({ where: { userId } });
        }
        await fixture?.cleanup();
        await admins?.cleanup();
        await prisma.user.deleteMany({
          where: { id: { in: users.map((u) => u.id) } },
        });
      } finally {
        await prisma.$disconnect();
        await store.cleanup();
        for (const [key, value] of Object.entries(priorEnvironment)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    });
    admins = await createAdminFixture(prisma);
    for (const name of ["A", "B", "empty"])
      users.push(
        await prisma.user.create({
          data: {
            nickname: `asset-library-${name}`,
            ...(name !== "empty"
              ? {
                  wallet: {
                    create: {
                      diamonds: 2000,
                      gachaTickets: name === "B" ? 1 : 0,
                    },
                  },
                }
              : {}),
          },
        }),
      );
    const [a, b, empty] = users;
    assert.ok(a && b && empty);
    const { AppModule } = await import("../app.module");
    app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const apiPrisma = app.get(PrismaService);
    const jwt = app.get(JwtService);
    const tokens = users.map((user) =>
      jwt.sign({ sub: user.id, typ: "access" }),
    );
    const origin = "http://127.0.0.1:3002";
    const json = (body: object, method = "POST"): RequestInit => ({
      method,
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const login = await fetch(
      base + "/admin/auth/login",
      json({ username: admins.owner.username, password: ADMIN_TEST_PASSWORD }),
    );
    assert.equal(login.status, 200, await login.clone().text());
    const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
    const fetchApi = (path: string, init: RequestInit = {}, actor = 0) =>
      fetch(base + path, {
        ...init,
        headers: {
          ...(actor >= 0 ? { authorization: `Bearer ${tokens[actor]}` } : {}),
          ...init.headers,
        },
      });
    fixture = await createAssetLibraryFixture(prisma, {
      userId: a.id,
      origin,
      ownerRequest: (path, init = {}) =>
        fetch(base + path, { ...init, headers: { cookie, ...init.headers } }),
      userRequest: (path, init) => fetchApi(path, init),
      itemCount: 21,
      repeatCopies: 21,
    });
    const f = fixture;
    async function request(
      path: string,
      status = 200,
      actor = 0,
      init: RequestInit = {},
    ) {
      const response = await fetchApi(path, init, actor);
      const body = await response.json();
      assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
      if (status === 200 && (!init.method || init.method === "GET"))
        assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      return body;
    }
    const assets = async (query = "", actor = 0) =>
      AssetLibraryPage.parse(
        await request(`/me/asset-library${query}`, 200, actor),
      );
    const asset = async (id: string, query = "") =>
      AssetLibraryDetail.parse(
        await request(`/me/asset-library/${id}${query}`),
      );
    const entitlement = async (id: string, actor = 0) =>
      EntitlementLibraryItem.parse(
        await request(`/me/entitlement-library/${id}`, 200, actor),
      );
    const rights = async (query = "") =>
      EntitlementLibraryPage.parse(
        await request(`/me/entitlement-library${query}`),
      );
    const draws = async (query = "") =>
      DrawLibraryPage.parse(await request(`/me/draw-library${query}`));
    const draw = async (id: string, actor = 0) =>
      DrawLibraryItem.parse(
        await request(`/me/draw-library/${id}`, 200, actor),
      );
    const userIds = users.map((u) => u.id);
    const snapshot = async () => ({
      users: await prisma.user.findMany({
        where: { id: { in: userIds } },
        orderBy: { id: "asc" },
      }),
      wallets: await prisma.wallet.findMany({
        where: { userId: { in: userIds } },
        orderBy: { userId: "asc" },
      }),
      ledger: await prisma.ledgerEntry.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
      assets: await prisma.owned.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
      rights: await prisma.entitlement.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
      draws: await prisma.gachaDraw.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
      results: await prisma.gachaDrawResult.findMany({
        where: { draw: { userId: { in: userIds } } },
        orderBy: { id: "asc" },
      }),
      progress: await prisma.userPoolProgress.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
      orders: await prisma.order.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
    });
    await t.test(
      "real historical publication, multi-artist snapshots and previews survive rename, version changes and closure",
      async () => {
        const before = await snapshot();
        const raw = await request("/me/asset-library?limit=100");
        const page = AssetLibraryPage.parse(raw);
        assert.deepEqual(page.stats, f.expectedStats);
        assert.equal(page.total, 23);
        assert.equal(page.items.length, 23);
        assert.deepEqual(page.filters.themes, ["古风", "日系"]);
        assert.deepEqual(
          page.filters.merchants.map((m) => m.id),
          [f.merchantId],
        );
        const historical = await asset(f.historicalAssetId);
        assert.equal(historical.asset.pool.title, f.historical.poolTitle);
        assert.equal(
          historical.asset.pool.merchant!.displayName,
          f.historical.merchantName,
        );
        assert.deepEqual(
          historical.asset.item.artists.map((artist) => artist.displayName),
          f.historical.artistNames,
        );
        assert.equal(
          historical.asset.item.title,
          f.historical.productTitles[0],
        );
        const current = await asset(f.ticketAssetId);
        assert.equal(current.asset.pool.title, f.current.poolTitle);
        assert.equal(
          current.asset.pool.merchant!.displayName,
          f.current.merchantName,
        );
        assert.deepEqual(
          current.asset.item.artists.map((artist) => artist.displayName),
          f.current.artistNames,
        );
        for (const ref of [historical.asset, current.asset]) {
          assert.equal(ref.historyIncomplete, false);
          const response = await fetch(base.slice(0, -4) + ref.item.previewUrl);
          assert.equal(response.status, 200);
          assert.match(
            response.headers.get("content-type") ?? "",
            /image\/webp/,
          );
          assert.equal(
            createHash("sha256")
              .update(Buffer.from(await response.arrayBuffer()))
              .digest("hex"),
            f.previews.find((p) => p.itemId === ref.itemId)!.sha256,
          );
        }
        const serialized = JSON.stringify(raw);
        for (const field of [
          "userId",
          "storageKey",
          "artworkUploadId",
          "originalVariantId",
          "previewVariantId",
          "seedDigest",
          "requestHash",
          "probabilitySnapshot",
        ])
          assert.equal(serialized.includes(`"${field}"`), false);
        for (const row of await prisma.fileVariant.findMany({
          where: { productId: { in: f.productIds } },
        }))
          assert.equal(serialized.includes(row.storageKey), false);
        for (const id of userIds) assert.equal(serialized.includes(id), false);
        assert.deepEqual(await snapshot(), before);
      },
    );
    await t.test(
      "filters search saved names and return whole-account statistics independent of the current page",
      async () => {
        const before = await snapshot();
        for (const [query, count] of [
          ["theme=" + encodeURIComponent("古风"), 22],
          ["theme=" + encodeURIComponent("日系"), 1],
          ["rarity=rare", 2],
          ["rarity=normal", 21],
          ["merchantId=" + f.merchantId, 23],
          ["q=" + encodeURIComponent(f.historical.productTitles[0]!), 3],
          ["q=" + encodeURIComponent("no such historical work"), 0],
        ] as const) {
          const page = await assets(`?limit=1&${query}`);
          assert.equal(page.total, count, query);
          assert.deepEqual(page.stats, f.expectedStats);
          assert.deepEqual(page.filters.themes, ["古风", "日系"]);
        }
        assert.deepEqual(await snapshot(), before);
      },
    );
    await t.test(
      "precise per-acquisition rights never merge different items or versions sharing a product",
      async () => {
        const primary = await asset(f.primaryAssetId);
        const historical = await asset(f.historicalAssetId);
        const ticket = await asset(f.ticketAssetId);
        assert.equal(primary.asset.productId, historical.asset.productId);
        assert.equal(primary.asset.productId, ticket.asset.productId);
        assert.notEqual(primary.asset.itemId, historical.asset.itemId);
        assert.equal(primary.entitlements.total, 21);
        assert.equal(primary.entitlements.items.length, 20);
        assert.ok(primary.entitlements.nextCursor);
        const next = await asset(
          f.primaryAssetId,
          `?cursor=${primary.entitlements.nextCursor}`,
        );
        assert.equal(next.entitlements.items.length, 1);
        const all = [...primary.entitlements.items, ...next.entitlements.items];
        assert.equal(new Set(all.map((e) => e.id)).size, 21);
        assert.ok(
          all.every(
            (e) =>
              e.source?.itemId === primary.asset.itemId &&
              e.source?.assetId === primary.asset.id,
          ),
        );
        assert.equal(historical.entitlements.total, 1);
        assert.equal(ticket.entitlements.total, 1);
        await request(
          `/me/asset-library/${f.primaryAssetId}?cursor=${historical.entitlements.items[0]!.id}`,
          400,
        );
        for (const item of all) {
          const view = await entitlement(item.id);
          assert.equal(view.source!.itemId, primary.asset.itemId);
          assert.equal(view.sourceState, "recorded");
          assert.equal(view.permissionState, "valid");
        }
      },
    );
    await t.test(
      "bounded full keyset pages include tied timestamps and preserve the old draw-history response",
      async () => {
        const timestamp = new Date("2026-09-01T08:00:00.000Z");
        await prisma.entitlement.updateMany({
          where: { userId: a.id },
          data: { acquiredAt: timestamp },
        });
        await prisma.gachaDraw.updateMany({
          where: { userId: a.id },
          data: { createdAt: timestamp },
        });
        const before = await snapshot();
        const actualAssets: string[] = [],
          actualRights: string[] = [],
          actualDraws: string[] = [],
          oldDraws: string[] = [];
        for (const [load, actual] of [
          [assets, actualAssets],
          [rights, actualRights],
          [draws, actualDraws],
        ] as const) {
          let cursor: string | null = null;
          do {
            const page: { items: { id: string }[]; nextCursor: string | null } =
              await load(`?limit=3${cursor ? `&cursor=${cursor}` : ""}`);
            actual.push(...page.items.map((item) => item.id));
            cursor = page.nextCursor;
            assert.ok(actual.length <= 100);
          } while (cursor);
        }
        let cursor: string | null = null;
        do {
          const page = DrawHistoryPage.parse(
            await request(
              `/gacha/draws?limit=2${cursor ? `&cursor=${cursor}` : ""}`,
            ),
          );
          oldDraws.push(...page.items.map((item: { id: string }) => item.id));
          cursor = page.nextCursor;
          assert.ok(
            Object.hasOwn(page.items[0]!, "userId"),
            "legacy DTO shape remains compatible",
          );
        } while (cursor);
        assert.deepEqual(actualAssets, [...f.assetIds].sort().reverse());
        assert.deepEqual(actualRights, [...f.entitlementIds].sort().reverse());
        assert.deepEqual(actualDraws, [...f.drawIds].sort().reverse());
        assert.deepEqual(oldDraws, actualDraws);
        for (const id of actualDraws) {
          const detail = await draw(id);
          const stored = before.draws.find((d) => d.id === id)!;
          assert.equal(detail.chargedDiamonds, stored.chargedDiamonds);
          assert.equal(detail.chargedTickets, stored.chargedTickets);
          assert.equal(detail.walletAfterDiamonds, stored.walletAfterDiamonds);
          assert.equal(detail.walletAfterTickets, stored.walletAfterTickets);
          for (const result of detail.results) {
            const entitled = before.rights.find(
              (e) => e.sourceDrawResultId === result.id,
            )!;
            assert.equal(result.entitlementId, entitled.id);
            assert.equal(
              result.assetId,
              f.assets.find((asset) => asset.itemId === result.itemId)!.id,
            );
          }
          const text = JSON.stringify(await request(`/me/draw-library/${id}`));
          for (const field of [
            "userId",
            "seedDigest",
            "requestHash",
            "probabilitySnapshot",
            "thumbUrlSnapshot",
            "storageKey",
          ])
            assert.equal(text.includes(`"${field}"`), false);
        }
        assert.ok(
          before.draws.some(
            (d) => d.chargedTickets === 1 && d.chargedDiamonds === 0,
          ),
        );
        assert.ok(
          before.draws.some(
            (d) => d.chargedDiamonds > 0 && d.chargedTickets === 0,
          ),
        );
        assert.deepEqual(await snapshot(), before);
      },
    );
    // Pause only actual SELECT results. The mutation still uses an independent real DB transaction.
    async function gatedRead(
      kind: "assets" | "entitlement",
      id: string | undefined,
      run: (arrived: Promise<void>, release: () => void) => Promise<void>,
    ) {
      const original = apiPrisma.$transaction.bind(apiPrisma);
      let enter!: () => void,
        release!: () => void,
        first = true;
      const arrived = new Promise<void>((resolve) => {
        enter = resolve;
      });
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      apiPrisma.$transaction = ((
        work: (tx: Prisma.TransactionClient) => Promise<unknown>,
        options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
      ) =>
        original(async (tx) => {
          const proxy = new Proxy(tx, {
            get(target, key) {
              if (kind === "assets" && key === "$queryRaw")
                return async (...args: Parameters<typeof tx.$queryRaw>) => {
                  const value = await tx.$queryRaw(...args);
                  if (
                    first &&
                    Array.isArray(value) &&
                    value.some(
                      (v) =>
                        v && typeof v === "object" && "itemPublication" in v,
                    )
                  ) {
                    first = false;
                    enter();
                    await hold;
                  }
                  return value;
                };
              if (kind === "entitlement" && key === "entitlement")
                return new Proxy(target.entitlement, {
                  get(delegate, method) {
                    if (method !== "findFirst")
                      return Reflect.get(delegate, method);
                    return async (
                      ...args: Parameters<typeof delegate.findFirst>
                    ) => {
                      const value = await delegate.findFirst(...args);
                      if (first && value?.id === id) {
                        first = false;
                        enter();
                        await hold;
                      }
                      return value;
                    };
                  },
                });
              return Reflect.get(target, key);
            },
          });
          return work(proxy);
        }, options)) as typeof apiPrisma.$transaction;
      try {
        await run(arrived, release);
      } finally {
        release();
        apiPrisma.$transaction = original;
      }
    }
    async function reached(arrived: Promise<void>, request: Promise<unknown>) {
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          arrived,
          request.then(() => {
            throw new Error("Read completed before barrier");
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("Read barrier timeout")),
              10_000,
            );
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    await t.test(
      "repeatable asset snapshot and stable ID anchor survive an actual concurrent duplicate acquisition",
      async () => {
        const firstPage = await assets("?limit=1");
        const firstDraws = await draws("?limit=2");
        const beforeTicket = await asset(f.ticketAssetId);
        await gatedRead("assets", undefined, async (arrived, release) => {
          const pending = assets("?limit=100");
          await reached(arrived, pending);
          try {
            await f.drawAgain();
          } finally {
            release();
          }
          const prior = await pending;
          assert.deepEqual(prior.stats, f.expectedStats);
          assert.equal(
            prior.items.find((item) => item.id === f.ticketAssetId)!.count,
            1,
          );
        });
        const current = await assets("?limit=100");
        assert.equal(
          current.stats.totalCopies,
          f.expectedStats.totalCopies + 1,
        );
        assert.equal(
          current.stats.duplicateCopies,
          f.expectedStats.duplicateCopies + 1,
        );
        assert.equal(
          current.stats.entitlementCount,
          f.expectedStats.entitlementCount + 1,
        );
        const afterTicket = await asset(f.ticketAssetId);
        assert.equal(afterTicket.asset.count, 2);
        assert.ok(
          afterTicket.asset.latestAcquiredAt >=
            beforeTicket.asset.latestAcquiredAt,
        );
        const ids = firstPage.items.map((item) => item.id);
        let cursor = firstPage.nextCursor;
        while (cursor) {
          const next = await assets(`?limit=3&cursor=${cursor}`);
          ids.push(...next.items.map((item) => item.id));
          cursor = next.nextCursor;
        }
        assert.deepEqual(ids, [...f.assetIds].sort().reverse());
        const drawIds = firstDraws.items.map((item) => item.id);
        cursor = firstDraws.nextCursor;
        while (cursor) {
          const next = await draws(`?limit=2&cursor=${cursor}`);
          drawIds.push(...next.items.map((item) => item.id));
          cursor = next.nextCursor;
        }
        assert.deepEqual(drawIds, [...f.drawIds].sort().reverse());
      },
    );
    await t.test(
      "anonymous/foreign reads and forged cursor/owner/filter parameters cannot disclose records or initialize data",
      async () => {
        // One actual B draw against the now-reopened ticket pool establishes authentic foreign anchors.
        const response = await fetchApi(
          "/gacha/draw",
          json({
            poolId: f.poolId,
            poolVersionId: f.versionIds[2],
            mode: "single",
            idempotencyKey: randomUUID(),
          }),
          1,
        );
        assert.equal(response.status, 201, await response.clone().text());
        const bAsset = await prisma.owned.findFirstOrThrow({
          where: { userId: b.id },
        });
        const bRight = await prisma.entitlement.findFirstOrThrow({
          where: { userId: b.id },
        });
        const bDraw = await prisma.gachaDraw.findFirstOrThrow({
          where: { userId: b.id },
        });
        const before = await snapshot();
        for (const path of [
          "/me/asset-library",
          "/me/entitlement-library",
          "/me/draw-library",
          `/me/asset-library/${f.primaryAssetId}`,
          `/me/entitlement-library/${f.entitlementIds[0]}`,
          `/me/draw-library/${f.drawIds[0]}`,
          "/gacha/draws",
        ])
          await request(path, 401, -1);
        for (const [prefix, ownId, foreignId] of [
          ["asset-library", f.primaryAssetId, bAsset.id],
          ["entitlement-library", f.entitlementIds[0]!, bRight.id],
          ["draw-library", f.drawIds[0]!, bDraw.id],
        ] as const) {
          await request(`/me/${prefix}/${ownId}`, 404, 1);
          const foreign = await request(`/me/${prefix}/${foreignId}`, 404);
          const absent = await request(`/me/${prefix}/missing`, 404);
          assert.deepEqual(foreign, absent);
          await request(`/me/${prefix}?cursor=${foreignId}`, 400);
          await request(`/me/${prefix}?cursor=missing`, 400);
          for (const query of [
            "limit=0",
            "limit=101",
            "limit=1.1",
            "limit=no",
            "cursor=",
            `cursor=${"x".repeat(201)}`,
            `userId=${b.id}`,
          ])
            await request(`/me/${prefix}?${query}`, 400);
          await request(`/me/${prefix}/${ownId}?userId=${b.id}`, 400);
        }
        for (const query of [
          "q=",
          "q=%20",
          "rarity=wrong",
          "theme=",
          "merchantId=",
          `q=${"x".repeat(81)}`,
        ])
          await request(`/me/asset-library?${query}`, 400);
        for (const query of [
          `cursor=${bDraw.id}`,
          "cursor=missing",
          "cursor=",
          `cursor=${"x".repeat(201)}`,
          `userId=${b.id}`,
        ])
          await request(`/gacha/draws?${query}`, 400);
        const emptyAssets = await assets("", 2);
        assert.deepEqual(emptyAssets.items, []);
        assert.equal(emptyAssets.total, 0);
        assert.deepEqual(emptyAssets.stats, {
          uniqueItems: 0,
          totalCopies: 0,
          duplicateCopies: 0,
          entitlementCount: 0,
          drawCount: 0,
        });
        assert.deepEqual(emptyAssets.filters, { themes: [], merchants: [] });
        assert.deepEqual(await request("/me/entitlement-library", 200, 2), {
          items: [],
          nextCursor: null,
          total: 0,
        });
        assert.deepEqual(await request("/me/draw-library", 200, 2), {
          items: [],
          nextCursor: null,
          total: 0,
        });
        assert.equal(
          await prisma.wallet.count({ where: { userId: empty.id } }),
          0,
        );
        assert.deepEqual(await snapshot(), before);
      },
    );
    await t.test(
      "permission is derived from saved expiry/uses and broken cross-account or product references reveal no source",
      async () => {
        const primary = await asset(f.primaryAssetId, "?limit=100");
        const ids = primary.entitlements.items.map((item) => item.id);
        const conditions = [
          {
            status: "verified" as const,
            kind: "perpetual_unlimited" as const,
            expiresAt: new Date(Date.now() - 1000),
            remainingUses: null,
          },
          {
            status: "verified" as const,
            kind: "credit_pack" as const,
            remainingUses: 0,
            expiresAt: null,
          },
          {
            status: "verified" as const,
            kind: "membership_included" as const,
            remainingUses: null,
            expiresAt: null,
          },
          {
            status: "verified" as const,
            kind: "credit_pack" as const,
            remainingUses: null,
            expiresAt: null,
          },
          {
            status: "downloaded" as const,
            kind: "membership_included" as const,
            remainingUses: 3,
            expiresAt: new Date(Date.now() + 86400000),
          },
        ];
        for (const [index, data] of conditions.entries())
          await prisma.entitlement.update({ where: { id: ids[index]! }, data });
        for (const [index, expected] of [
          "expired",
          "exhausted",
          "invalid",
          "invalid",
          "valid",
        ].entries())
          assert.equal(
            (await entitlement(ids[index]!)).permissionState,
            expected,
          );
        const bRight = await prisma.entitlement.findFirstOrThrow({
          where: { userId: b.id },
        });
        const foreignSource = bRight.sourceDrawResultId!;
        await prisma.entitlement.update({
          where: { id: bRight.id },
          data: { sourceDrawResultId: null },
        });
        await prisma.entitlement.update({
          where: { id: ids[5]! },
          data: { sourceDrawResultId: foreignSource },
        });
        const before = await snapshot();
        const raw = await request(`/me/entitlement-library/${ids[5]}`);
        const invalid = EntitlementLibraryItem.parse(raw);
        assert.equal(invalid.sourceState, "inconsistent");
        assert.equal(invalid.permissionState, "invalid");
        assert.equal(invalid.source, null);
        assert.equal(invalid.previewUrl, null);
        for (const secret of [b.id, foreignSource])
          assert.equal(JSON.stringify(raw).includes(secret), false);
        assert.equal((await asset(f.primaryAssetId)).entitlements.total, 20);
        const bDraw = await prisma.gachaDraw.findFirstOrThrow({
          where: { userId: b.id },
        });
        assert.equal((await draw(bDraw.id, 1)).results[0]!.entitlementId, null);
        const unrecorded = await entitlement(bRight.id, 1);
        assert.equal(unrecorded.sourceState, "unrecorded");
        assert.equal(unrecorded.source, null);
        assert.deepEqual(await snapshot(), before);
        await prisma.entitlement.update({
          where: { id: ids[6]! },
          data: { productId: f.productIds[1]!, artworkUploadId: null },
        });
        assert.equal((await entitlement(ids[6]!)).sourceState, "inconsistent");
        assert.equal((await entitlement(ids[6]!)).permissionState, "invalid");
        assert.equal((await asset(f.primaryAssetId)).entitlements.total, 19);
      },
    );
    await t.test(
      "legacy missing snapshots are explicit and never substituted with current catalog metadata",
      async () => {
        const version = await prisma.poolVersion.findUniqueOrThrow({
          where: { id: f.versionIds[0]! },
        });
        const item = await prisma.poolItem.findUniqueOrThrow({
          where: {
            id: f.assets.find((asset) => asset.id === f.historicalAssetId)!
              .itemId,
          },
        });
        const legacy = await prisma.poolItem.create({
          data: {
            versionId: version.id,
            name: "CURRENT_ONLY_NAME",
            rarity: "hidden",
            rate: 1,
            totalStock: 1,
            remainingStock: 1,
            productId: null,
            thumbUrl: "https://private.invalid/master.png",
          },
        });
        const owned = await prisma.owned.create({
          data: { userId: a.id, itemId: legacy.id },
        });
        try {
          await prisma.poolVersion.update({
            where: { id: version.id },
            data: { publication: Prisma.DbNull },
          });
          await prisma.poolItem.update({
            where: { id: item.id },
            data: {
              name: "CHANGED_CURRENT_NAME",
              thumbUrl: "https://private.invalid/master.png",
              publication: Prisma.DbNull,
            },
          });
          const old = await asset(f.historicalAssetId);
          assert.equal(old.asset.item.title, f.historical.productTitles[0]);
          assert.equal(old.asset.pool.title, null);
          assert.deepEqual(old.asset.pool.themes, []);
          assert.equal(old.asset.item.previewUrl, null);
          assert.equal(old.asset.historyIncomplete, true);
          const raw = await request(`/me/asset-library/${owned.id}`);
          const missing = AssetLibraryDetail.parse(raw);
          assert.equal(missing.asset.item.title, null);
          assert.equal(missing.asset.item.rarity, null);
          assert.deepEqual(missing.asset.item.artists, []);
          assert.equal(missing.asset.item.previewUrl, null);
          assert.equal(missing.asset.pool.merchant, null);
          assert.equal(missing.asset.historyIncomplete, true);
          assert.equal(missing.entitlements.total, 0);
          assert.equal(
            JSON.stringify(raw).includes("CURRENT_ONLY_NAME"),
            false,
          );
          assert.equal(JSON.stringify(raw).includes("private.invalid"), false);
        } finally {
          await prisma.owned.delete({ where: { id: owned.id } });
          await prisma.poolItem.delete({ where: { id: legacy.id } });
          await prisma.poolVersion.update({
            where: { id: version.id },
            data: { publication: version.publication as Prisma.InputJsonValue },
          });
          await prisma.poolItem.update({
            where: { id: item.id },
            data: {
              name: item.name,
              thumbUrl: item.thumbUrl,
              publication: item.publication as Prisma.InputJsonValue,
            },
          });
        }
      },
    );
    await t.test(
      "account deletion revokes an in-flight snapshot and every new archive read",
      async () => {
        const id = f.entitlementIds[0]!;
        await gatedRead("entitlement", id, async (arrived, release) => {
          const pending = request(`/me/entitlement-library/${id}`, 401);
          await reached(arrived, pending);
          try {
            await request("/auth/account", 200, 0, { method: "DELETE" });
          } finally {
            release();
          }
          await pending;
        });
        for (const path of [
          "/me/asset-library",
          `/me/asset-library/${f.primaryAssetId}`,
          "/me/entitlement-library",
          `/me/entitlement-library/${id}`,
          "/me/draw-library",
          `/me/draw-library/${f.drawIds[0]}`,
          "/gacha/draws",
        ])
          await request(path, 401);
      },
    );
  },
);
