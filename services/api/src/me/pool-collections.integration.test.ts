import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient, type Prisma } from "@prisma/client";
import { PoolCollectionPage, PoolCollectionState } from "@lumio/shared";
import { configureHttp } from "../http";
import { PrismaService } from "../prisma/prisma.service";
import { createPoolCollectionFixture } from "../testing/pool-collection-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: private pool favorites and bounded history",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 90_000,
  },
  async (t) => {
    const prisma = new PrismaClient();
    const fixture = await createPoolCollectionFixture(1005);
    const users = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        prisma.user.create({ data: { nickname: `收藏测试${i}` } }),
      ),
    );
    const [a, b, capacity, history, deleting, fault] = users;
    assert.ok(a && b && capacity && history && deleting && fault);
    let app: INestApplication | undefined;
    let base = "";
    t.after(async () => {
      try {
        await app?.close();
        await prisma.user.deleteMany({
          where: { id: { in: users.map((u) => u.id) } },
        });
        await fixture.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    const startApp = async () => {
      const { AppModule } = await import("../app.module");
      app = await NestFactory.create(AppModule, {
        logger: false,
        abortOnError: false,
      });
      configureHttp(app);
      await app.listen(0, "127.0.0.1");
      base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    };
    await startApp();
    const jwt = app!.get(JwtService);
    const token = (userId = a.id) => jwt.sign({ sub: userId, typ: "access" });
    const call = async (
      path: string,
      method = "GET",
      body?: unknown,
      status = 200,
      userId: string | null = a.id,
    ) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          ...(userId ? { authorization: `Bearer ${token(userId)}` } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const json: unknown = await response.json();
      assert.equal(
        response.status,
        status,
        `${method} ${path}: ${JSON.stringify(json)}`,
      );
      if (status === 200 && path.startsWith("/me/collections"))
        assert.equal(response.headers.get("cache-control"), "no-store");
      return json;
    };
    const state = async (poolId: string, userId = a.id) =>
      PoolCollectionState.parse(
        await call(`/me/collections/${poolId}`, "GET", undefined, 200, userId),
      );
    const favorite = (
      poolId: string,
      value = true,
      userId = a.id,
      status = 200,
    ) =>
      call(
        `/me/collections/${poolId}/favorite`,
        "PUT",
        { favorite: value },
        status,
        userId,
      );
    const view = (poolId: string, userId = a.id, status = 200) =>
      call(`/me/collections/${poolId}/view`, "POST", {}, status, userId);
    const list = async (kind = "favorites", userId = a.id, extra = "") =>
      PoolCollectionPage.parse(
        await call(
          `/me/collections?kind=${kind}${extra}`,
          "GET",
          undefined,
          200,
          userId,
        ),
      );
    const first = fixture.ids[0]!,
      second = fixture.ids[1]!;

    await t.test(
      "anonymous and forged ownership fields are rejected",
      async () => {
        for (const [path, method, body] of [
          ["/me/collections?kind=favorites", "GET", undefined],
          [`/me/collections/${first}`, "GET", undefined],
          [`/me/collections/${first}/favorite`, "PUT", { favorite: true }],
          [`/me/collections/${first}/view`, "POST", {}],
        ] as const)
          await call(path, method, body, 401, null);
        await call(
          `/me/collections/${first}/favorite`,
          "PUT",
          { favorite: true, userId: b.id },
          400,
        );
        await call(
          `/me/collections/${first}/view`,
          "POST",
          { userId: b.id },
          400,
        );
        await call(
          `/me/collections?kind=favorites&userId=${b.id}`,
          "GET",
          undefined,
          400,
        );
        await call(
          `/me/collections/${first}/favorite`,
          "PUT",
          { favorite: "false" },
          400,
        );
        await call(`/me/collections/${first}/view`, "POST", [], 400);
      },
    );

    await t.test(
      "pagination rejects missing kind, invalid bounds and extra fields",
      async () => {
        for (const query of [
          "",
          "?kind=other",
          "?kind=favorites&page=0",
          "?kind=history&pageSize=51",
          "?kind=favorites&page=1.5",
        ])
          await call(`/me/collections${query}`, "GET", undefined, 400);
      },
    );

    await t.test(
      "desired favorite state is persistent, idempotent and isolated by account",
      async () => {
        assert.deepEqual(await state(first), {
          poolId: first,
          favorite: false,
          viewedAt: null,
        });
        await Promise.all(Array.from({ length: 8 }, () => favorite(first)));
        assert.equal(
          await prisma.userPoolFavorite.count({
            where: { userId: a.id, poolId: first },
          }),
          1,
        );
        const before = await prisma.userPoolFavorite.findUniqueOrThrow({
          where: { userId_poolId: { userId: a.id, poolId: first } },
        });
        await favorite(first);
        const after = await prisma.userPoolFavorite.findUniqueOrThrow({
          where: { userId_poolId: { userId: a.id, poolId: first } },
        });
        assert.equal(after.recordedAt.getTime(), before.recordedAt.getTime());
        assert.equal((await state(first)).favorite, true);
        assert.deepEqual(await state(first, b.id), {
          poolId: first,
          favorite: false,
          viewedAt: null,
        });
        await favorite(first, false, b.id);
        assert.equal((await state(first)).favorite, true);
        assert.equal((await list("favorites", b.id)).total, 0);
        await favorite(second, false);
        assert.equal((await list()).total, 1);
      },
    );

    await t.test(
      "view updates history without changing favorite or another account",
      async () => {
        const one = PoolCollectionState.parse(await view(first));
        const two = PoolCollectionState.parse(await view(first));
        assert.equal(one.favorite, true);
        assert.ok(two.viewedAt && one.viewedAt && two.viewedAt > one.viewedAt);
        assert.equal((await list("history")).total, 1);
        assert.equal((await state(first, b.id)).viewedAt, null);
      },
    );

    await t.test(
      "Pool-to-User foreign keys complete while collection waits User-to-Pool without deadlock",
      async () => {
        let locked!: () => void, proceed!: () => void;
        const poolLocked = new Promise<void>((resolve) => {
          locked = resolve;
        });
        const acquireForeignKey = new Promise<void>((resolve) => {
          proceed = resolve;
        });
        let holderPid = 0;
        const poolFirst = prisma.$transaction(
          async (tx) => {
            const [connection] = await tx.$queryRaw<
              { pid: number }[]
            >`SELECT pg_backend_pid() AS pid`;
            holderPid = connection!.pid;
            await tx.$queryRaw`SELECT id FROM "Pool" WHERE id = ${first} FOR UPDATE`;
            locked();
            await acquireForeignKey;
            // Same Pool -> User FK acquisition as GachaService's progress creation.
            await tx.userPoolProgress.create({
              data: { userId: b.id, poolId: first, poolVersionId: first },
            });
          },
          { timeout: 10_000 },
        );
        await poolLocked;
        const waitingFavorite = favorite(first, true, b.id);
        try {
          const deadline = Date.now() + 5000;
          while (true) {
            const waiters = await prisma.$queryRaw<{ query: string }[]>`
          SELECT query FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND ${holderPid}::integer = ANY(pg_blocking_pids(pid))`;
            if (waiters.some((row) => row.query.includes('FROM "Pool"'))) break;
            assert.ok(
              Date.now() < deadline,
              "Collection must actually wait on the held Pool row",
            );
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          proceed();
          await Promise.all([poolFirst, waitingFavorite]);
          assert.equal((await state(first, b.id)).favorite, true);
          await favorite(first, false, b.id);
        } finally {
          proceed();
          await Promise.allSettled([poolFirst, waitingFavorite]);
        }
      },
    );

    await t.test(
      "unavailable pool rules match the public catalog, and private state reveals no draft",
      async () => {
        const ids = fixture.ids.slice(70, 75);
        await prisma.pool.update({
          where: { id: ids[0]! },
          data: { status: "draft" },
        });
        await prisma.pool.update({
          where: { id: ids[1]! },
          data: { startsAt: new Date(Date.now() + 60_000) },
        });
        await prisma.pool.update({
          where: { id: ids[2]! },
          data: { endsAt: new Date(Date.now() - 60_000) },
        });
        await prisma.poolVersion.update({
          where: { id: ids[3]! },
          data: { isCurrent: false },
        });
        await prisma.product.update({
          where: { id: ids[4]! },
          data: { managementStatus: "draft" },
        });
        for (const id of [...ids, "not-a-real-pool"]) {
          await favorite(id, true, a.id, 404);
          await view(id, a.id, 404);
          assert.deepEqual(await state(id), {
            poolId: id,
            favorite: false,
            viewedAt: null,
          });
        }
        assert.equal(
          await prisma.userPoolFavorite.count({ where: { userId: a.id } }),
          1,
        );
      },
    );

    await t.test(
      "hidden pools remain in lists and may be unfavorited; unknown clears are safe",
      async () => {
        await prisma.pool.update({
          where: { id: first },
          data: { status: "draft" },
        });
        assert.equal((await state(first)).favorite, true);
        assert.equal((await list()).items[0]?.poolId, first);
        assert.equal((await list("history")).items[0]?.poolId, first);
        await favorite(first, false);
        await favorite("not-a-real-pool", false);
        assert.equal((await state(first)).favorite, false);
        await prisma.pool.update({
          where: { id: first },
          data: { status: "live" },
        });
      },
    );

    await t.test(
      "concurrent favorite writes enforce 1000 limit and repeated true remains safe at the limit",
      async () => {
        await prisma.userPoolFavorite.createMany({
          data: fixture.ids
            .slice(0, 999)
            .map((poolId) => ({ userId: capacity.id, poolId })),
        });
        const candidates = fixture.ids.slice(999, 1001);
        const responses = await Promise.all(
          candidates.map((poolId) =>
            fetch(`${base}/me/collections/${poolId}/favorite`, {
              method: "PUT",
              headers: {
                authorization: `Bearer ${token(capacity.id)}`,
                "content-type": "application/json",
              },
              body: JSON.stringify({ favorite: true }),
            }),
          ),
        );
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 422]);
        for (const response of responses) await response.body?.cancel();
        const winner =
          candidates[responses.findIndex((r) => r.status === 200)]!;
        await favorite(winner, true, capacity.id);
        assert.equal(
          await prisma.userPoolFavorite.count({
            where: { userId: capacity.id },
          }),
          1000,
        );
      },
    );

    await t.test(
      "history deduplicates and evicts to exactly the latest 50 under concurrent writes",
      async () => {
        await prisma.userPoolHistory.createMany({
          data: fixture.ids.slice(0, 49).map((poolId, i) => ({
            userId: history.id,
            poolId,
            recordedAt: new Date(1_000 + i),
          })),
        });
        await Promise.all(
          fixture.ids.slice(49, 59).map((poolId) => view(poolId, history.id)),
        );
        await Promise.all(
          Array.from({ length: 4 }, () => view(first, history.id)),
        );
        const result = await list("history", history.id, "&pageSize=50");
        assert.equal(result.total, 50);
        assert.equal(new Set(result.items.map((row) => row.poolId)).size, 50);
        assert.equal(result.items[0]?.poolId, first);
        assert.ok(result.items.some((row) => row.poolId === fixture.ids[58]));
        assert.equal(
          result.items.some((row) => row.poolId === second),
          false,
        );
        assert.equal(
          await prisma.userPoolHistory.count({ where: { userId: history.id } }),
          50,
        );
      },
    );

    await t.test(
      "pagination is stable and past-end is an empty page with unchanged total",
      async () => {
        const one = await list("history", history.id);
        const two = await list("history", history.id, "&page=2");
        assert.equal(one.items.length, 20);
        assert.equal(two.items.length, 20);
        assert.equal(
          new Set([...one.items, ...two.items].map((row) => row.poolId)).size,
          40,
        );
        const past = await list("history", history.id, "&page=100");
        assert.deepEqual(past, {
          items: [],
          total: 50,
          page: 100,
          pageSize: 20,
        });
      },
    );

    await t.test(
      "a database failure during eviction rolls back the new mark and old history",
      async () => {
        await prisma.userPoolHistory.createMany({
          data: fixture.ids.slice(0, 50).map((poolId, i) => ({
            userId: fault.id,
            poolId,
            recordedAt: new Date(1_000 + i),
          })),
        });
        const trigger = `collections_fault_${randomUUID().replaceAll("-", "")}`;
        const userLiteral = fault.id.replaceAll("'", "''");
        try {
          await prisma.$executeRawUnsafe(
            `CREATE FUNCTION "${trigger}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD."userId" = '${userLiteral}' THEN RAISE EXCEPTION 'injected history eviction failure'; END IF; RETURN OLD; END $$`,
          );
          await prisma.$executeRawUnsafe(
            `CREATE TRIGGER "${trigger}" BEFORE DELETE ON "UserPoolHistory" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
          );
          await view(fixture.ids[50]!, fault.id, 500);
          assert.equal(
            await prisma.userPoolHistory.count({ where: { userId: fault.id } }),
            50,
          );
          assert.equal(
            await prisma.userPoolHistory.count({
              where: { userId: fault.id, poolId: fixture.ids[50] },
            }),
            0,
          );
          assert.equal(
            await prisma.userPoolHistory.count({
              where: { userId: fault.id, poolId: first },
            }),
            1,
          );
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS "${trigger}" ON "UserPoolHistory"`,
          );
          await prisma.$executeRawUnsafe(
            `DROP FUNCTION IF EXISTS "${trigger}"()`,
          );
        }
        await view(fixture.ids[50]!, fault.id);
        assert.equal(
          await prisma.userPoolHistory.count({ where: { userId: fault.id } }),
          50,
        );
      },
    );

    await t.test(
      "deletion clears marks and requests past JWT cannot recreate them",
      async () => {
        await favorite(first, true, deleting.id);
        await view(first, deleting.id);
        const service = app!.get(PrismaService);
        const original = service.$transaction.bind(service);
        let entered = 0,
          signalEntered!: () => void,
          release!: () => void;
        const bothEntered = new Promise<void>((resolve) => {
          signalEntered = resolve;
        });
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        service.$transaction = (async (
          work: (tx: Prisma.TransactionClient) => Promise<unknown>,
        ) => {
          if (entered < 2) {
            entered++;
            if (entered === 2) signalEntered();
            await gate;
          }
          return original(work);
        }) as typeof service.$transaction;
        const pending = [
          favorite(second, true, deleting.id, 401),
          view(second, deleting.id, 401),
        ];
        let timer: NodeJS.Timeout | undefined;
        try {
          await Promise.race([
            bothEntered,
            Promise.all(pending).then(() => {
              throw new Error(
                "Expected writes after JWT to wait at transaction boundary",
              );
            }),
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(new Error("Collection race barrier timeout")),
                5000,
              );
            }),
          ]);
          await call("/auth/account", "DELETE", undefined, 200, deleting.id);
          release();
          await Promise.all(pending);
        } finally {
          release();
          service.$transaction = original;
          if (timer) clearTimeout(timer);
          await Promise.allSettled(pending);
        }
        assert.equal(
          await prisma.userPoolFavorite.count({
            where: { userId: deleting.id },
          }),
          0,
        );
        assert.equal(
          await prisma.userPoolHistory.count({
            where: { userId: deleting.id },
          }),
          0,
        );
        await call(
          "/me/collections?kind=favorites",
          "GET",
          undefined,
          401,
          deleting.id,
        );
        assert.equal((await list("history", history.id)).total, 50);
      },
    );

    await t.test(
      "HTTP state survives server recreation and does not rely on process memory",
      async () => {
        await favorite(first);
        const expected = await state(first);
        await app!.close();
        await startApp();
        assert.deepEqual(await state(first), expected);
        assert.equal((await list()).total, 1);
      },
    );
  },
);
