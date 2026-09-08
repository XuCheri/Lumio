import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { FileVariantKind, PrismaClient, type Prisma } from "@prisma/client";
import { configureHttp } from "../http";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 权益专属下载、有效期及并发撤销",
  {
    skip: !postgresIntegrationEnabled(),
  },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const fixture = await createGachaFixture(prisma);
    const otherId = await fixture.createUser();
    const items = await prisma.poolItem.findMany({
      where: { versionId: fixture.versionId },
      orderBy: { id: "asc" },
    });
    const productId = items[0]!.productId!;
    const secondProduct = items[1]!.productId!;
    t.after(async () => {
      try {
        await app.close();
        await prisma.fileVariant.deleteMany({
          where: { productId: { in: [productId, secondProduct] } },
        });
        await fixture.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/me/entitlements`;
    const token = app
      .get(JwtService)
      .sign({ sub: fixture.userId, typ: "access" });
    const otherToken = app
      .get(JwtService)
      .sign({ sub: otherId, typ: "access" });
    const createEntitlement = (
      data: Partial<Prisma.EntitlementUncheckedCreateInput> = {},
    ) =>
      prisma.entitlement.create({
        data: {
          userId: fixture.userId,
          productId,
          title: "下载测试作品",
          deliveryType: "image",
          license: "personal",
          thumbUrl: "",
          traceId: randomUUID(),
          ...data,
        },
      });
    const createFile = (
      data: Partial<Prisma.FileVariantUncheckedCreateInput> = {},
    ) =>
      prisma.fileVariant.create({
        data: {
          productId,
          kind: "traced_original",
          storageKey: `test-deliveries/${randomUUID()}.png`,
          mime: "image/png",
          bytes: 100,
          ...data,
        },
      });
    const entitlement = await createEntitlement();
    const request = async (id = entitlement.id, status = 200, auth = token) => {
      const response = await fetch(`${base}/${id}/download`, {
        headers: auth ? { authorization: `Bearer ${auth}` } : {},
      });
      const body = (await response.json()) as {
        url?: string;
        expiresAt?: string;
        entitlementId?: string;
        message?: string;
      };
      assert.equal(
        response.status,
        status,
        `download ${id}: ${body.message ?? "signed response"}`,
      );
      if (status !== 200) assert.equal(body.url, undefined);
      else {
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(body.entitlementId, id);
      }
      return body;
    };
    const statusOf = async (id = entitlement.id) =>
      (await prisma.entitlement.findUniqueOrThrow({ where: { id } })).status;

    await t.test(
      "匿名拒绝；不存在或他人权益统一 404，先检查归属再检查存储",
      async () => {
        await request(entitlement.id, 401, "");
        const config = app.get(ConfigService);
        const secret = config.get("S3_SECRET_KEY");
        config.set("S3_SECRET_KEY", "");
        try {
          await request("missing", 404);
          await request(entitlement.id, 404, otherToken);
        } finally {
          config.set("S3_SECRET_KEY", secret);
        }
        assert.equal(await statusOf(), "verified");
      },
    );

    await t.test(
      "无文件和全部七种未绑定旧文件均不回退；同作品另一买家的成品不串用",
      async () => {
        await request(entitlement.id, 404);
        for (const kind of Object.values(FileVariantKind)) {
          const file = await createFile({ kind });
          await request(entitlement.id, 404);
          await prisma.fileVariant.delete({ where: { id: file.id } });
        }
        const other = await createEntitlement({ userId: otherId });
        await createFile({ entitlementId: other.id });
        await request(entitlement.id, 404);
        assert.equal(await statusOf(), "verified");
      },
    );

    const file = await createFile({ entitlementId: entitlement.id });
    await t.test(
      "仅签自己的成品，链接最长 15 分钟；重试不计次、不标记已下载",
      async () => {
        const results = await Promise.all([request(), request()]);
        for (const body of results) {
          const url = new URL(body.url!);
          assert.equal(url.pathname, `/lumio-test/${file.storageKey}`);
          assert.equal(url.searchParams.get("X-Amz-Expires"), "900");
        }
        assert.equal(await statusOf(), "downloadable");
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: { status: "downloaded" },
        });
        await request();
        assert.equal(await statusOf(), "downloaded");
        const newest = await createFile({
          entitlementId: entitlement.id,
          createdAt: new Date(Date.now() + 1000),
        });
        assert.equal(
          new URL((await request()).url!).pathname,
          `/lumio-test/${newest.storageKey}`,
        );
        await prisma.fileVariant.delete({ where: { id: newest.id } });
      },
    );

    await t.test(
      "无效状态、过期、耗尽及不完整的次数／会员权益均拒绝；短期链接不超期",
      async () => {
        const reset = {
          status: "verified",
          kind: "perpetual_unlimited",
          expiresAt: null,
          remainingUses: null,
        } as const;
        for (const invalid of [
          { status: "expired", expiresAt: new Date(Date.now() + 60_000) },
          { status: "downloaded", expiresAt: new Date(Date.now() - 1) },
          { kind: "credit_pack", remainingUses: 0 },
          { kind: "credit_pack", remainingUses: null },
          { kind: "membership_included", expiresAt: null },
        ] satisfies Prisma.EntitlementUpdateInput[]) {
          const before = await prisma.entitlement.update({
            where: { id: entitlement.id },
            data: { ...reset, ...invalid },
          });
          await request(entitlement.id, 403);
          assert.deepEqual(
            await prisma.entitlement.findUnique({
              where: { id: entitlement.id },
            }),
            before,
          );
        }
        const expiresAt = new Date(Date.now() + 65_000);
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: { ...reset, kind: "credit_pack", remainingUses: 2, expiresAt },
        });
        const signed = await request();
        assert.ok(
          Number(new URL(signed.url!).searchParams.get("X-Amz-Expires")) <= 65,
        );
        assert.ok(Date.parse(signed.expiresAt!) <= expiresAt.getTime());
        assert.equal(
          (
            await prisma.entitlement.findUniqueOrThrow({
              where: { id: entitlement.id },
            })
          ).remainingUses,
          2,
        );
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: { ...reset, kind: "membership_included", expiresAt },
        });
        await request();
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: reset,
        });
      },
    );

    await t.test(
      "文件类型必须匹配交付；流程、素材集合和未知类型不能下载源文件",
      async () => {
        for (const deliveryType of [
          "watermark_flow",
          "watermark_pack",
          "bundle",
          "unknown",
          "toString",
        ]) {
          const unsupported = await createEntitlement({ deliveryType });
          await createFile({ entitlementId: unsupported.id });
          await request(unsupported.id, 422);
        }
        for (const kind of ["psd_package", "live2d_package"] as const) {
          const packaged = await createEntitlement({ deliveryType: kind });
          await createFile({ entitlementId: packaged.id });
          await request(packaged.id, 404);
          const matched = await createFile({
            entitlementId: packaged.id,
            kind,
          });
          assert.equal(
            new URL((await request(packaged.id)).url!).pathname,
            `/lumio-test/${matched.storageKey}`,
          );
        }
        await prisma.fileVariant.update({
          where: { id: file.id },
          data: { bytes: 0 },
        });
        await request(entitlement.id, 404);
        await prisma.fileVariant.update({
          where: { id: file.id },
          data: { bytes: 100 },
        });
      },
    );

    await t.test(
      "数据库拒绝跨作品绑定及母版／预览／授权书绑定，已绑定权益不能删除",
      async () => {
        await assert.rejects(
          createFile({
            entitlementId: entitlement.id,
            productId: secondProduct,
          }),
          { code: "P2003" },
        );
        for (const kind of [
          "original_master",
          "preview",
          "watermarked_preview",
          "license",
        ] as const)
          await assert.rejects(
            createFile({ entitlementId: entitlement.id, kind }),
            /FileVariant_delivery_kind_check/,
          );
        await assert.rejects(
          prisma.entitlement.delete({ where: { id: entitlement.id } }),
          { code: "P2003" },
        );
        await assert.rejects(
          prisma.entitlement.update({
            where: { id: entitlement.id },
            data: { remainingUses: -1 },
          }),
          /Entitlement_remainingUses_nonnegative_check/,
        );
      },
    );

    // Observe a real blocked SQL statement rather than assume a timer means the request started.
    const whileLocked = async (
      hold: (tx: Prisma.TransactionClient) => Promise<unknown>,
      table: string,
      expected: number,
      beforeRelease?: () => Promise<void>,
    ) => {
      let release!: () => void, ready!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const started = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const holder = prisma.$transaction(
        async (tx) => {
          await hold(tx);
          ready();
          await gate;
        },
        { timeout: 10_000 },
      );
      await Promise.race([started, holder]);
      const response = request(entitlement.id, expected);
      let observed = false;
      try {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const rows = await prisma.$queryRaw<{ count: bigint }[]>`
          SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
          AND wait_event_type = 'Lock' AND query LIKE ${`%"${table}"%FOR %`}
        `;
          if (Number(rows[0]?.count)) {
            observed = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        await beforeRelease?.();
      } finally {
        release();
        await holder;
      }
      await response;
      assert.equal(observed, true, `download must wait on ${table}`);
    };

    await t.test(
      "并发失效先提交时拒绝签名；等待文件锁期间到期也拒绝并回滚状态",
      async () => {
        await whileLocked(
          (tx) =>
            tx.entitlement.update({
              where: { id: entitlement.id },
              data: { status: "expired" },
            }),
          "Entitlement",
          403,
        );
        assert.equal(await statusOf(), "expired");
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: { status: "verified", expiresAt: null },
        });
        await whileLocked(
          (tx) =>
            tx.fileVariant.update({
              where: { id: file.id },
              data: { entitlementId: null },
            }),
          "FileVariant",
          404,
        );
        assert.equal(await statusOf(), "verified");
        await prisma.fileVariant.update({
          where: { id: file.id },
          data: { entitlementId: entitlement.id },
        });
        const expiresAt = new Date(Date.now() + 1800);
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: { expiresAt },
        });
        await whileLocked(
          (tx) =>
            tx.$queryRaw`SELECT id FROM "FileVariant" WHERE id = ${file.id} FOR UPDATE`,
          "FileVariant",
          403,
          async () => {
            await new Promise((resolve) =>
              setTimeout(
                resolve,
                Math.max(0, expiresAt.getTime() - Date.now() + 50),
              ),
            );
          },
        );
        assert.equal(await statusOf(), "verified");
        await prisma.entitlement.update({
          where: { id: entitlement.id },
          data: { expiresAt: null },
        });
      },
    );

    await t.test(
      "缺存储配置或数据库写入失败不返回链接、不改变权益",
      async () => {
        const config = app.get(ConfigService);
        const secret = config.get("S3_SECRET_KEY");
        config.set("S3_SECRET_KEY", "");
        try {
          const body = await request(entitlement.id, 503);
          assert.match(body.message!, /S3_SECRET_KEY/);
          assert.equal(await statusOf(), "verified");
        } finally {
          config.set("S3_SECRET_KEY", secret);
        }
        const trigger = `download_fail_${randomUUID().replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW.id = '${entitlement.id}' THEN RAISE EXCEPTION 'test delivery status failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER "${trigger}" BEFORE UPDATE ON "Entitlement" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
        );
        try {
          await request(entitlement.id, 500);
          assert.equal(await statusOf(), "verified");
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER "${trigger}" ON "Entitlement"`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
        }
        await request();
      },
    );
  },
);
