import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import type {
  WatermarkDraftView,
  WatermarkProductView,
  WatermarkReviewSummary,
  WatermarkRecipe,
  WatermarkProductVersionView,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import { reviewRecipe } from "../testing/watermark-review-fixture";
import { cleanupWatermarkProducts } from "../testing/watermark-product-fixture";
import { WatermarkProductService } from "./watermark-product.service";

test(
  "PostgreSQL + HTTP: approved flow product preparation and immutable versions",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const store = await createObjectStoreFixture();
    Object.assign(process.env, store.env);
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient(),
      admins = await createAdminFixture(prisma);
    const a = await prisma.user.create({ data: { nickname: "商品作者A" } }),
      b = await prisma.user.create({ data: { nickname: "商品作者B" } });
    const ids = [a.id, b.id];
    t.after(async () => {
      try {
        await app.close();
        await cleanupWatermarkProducts(prisma, ids);
        const reviews = await prisma.watermarkReview.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        });
        await prisma.adminAuditLog.deleteMany({
          where: { targetId: { in: reviews.map((r) => r.id) } },
        });
        await prisma.watermarkReview.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.watermarkDraftMaterial.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.watermarkDraftRevision.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.watermarkDraft.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.watermarkMaterial.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
        await admins.cleanup();
      } finally {
        await prisma.$disconnect();
        await store.cleanup();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002",
      jwt = app.get(JwtService),
      tokenA = jwt.sign({ sub: a.id, typ: "access" }),
      tokenB = jwt.sign({ sub: b.id, typ: "access" });
    let owner = "",
      viewer = "";
    const write = (body: unknown, method = "POST") => ({
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin },
    });
    const raw = (path: string, init: RequestInit = {}, identity = "owner") =>
      fetch(base + path, {
        ...init,
        headers: {
          ...(identity === "A" || identity === "B"
            ? { authorization: `Bearer ${identity === "A" ? tokenA : tokenB}` }
            : {
                cookie:
                  identity === "owner"
                    ? owner
                    : identity === "viewer"
                      ? viewer
                      : "",
              }),
          ...init.headers,
        },
      });
    async function req<T = any>(
      path: string,
      status = 200,
      init: RequestInit = {},
      identity = "owner",
    ): Promise<T> {
      const response = await raw(path, init, identity),
        body = await response.json();
      assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
      return body as T;
    }
    const path = "/admin/watermark-products",
      reviewPath = "/admin/watermark-reviews";
    const products = app.get(WatermarkProductService);
    async function draft(
      prior?: WatermarkDraftView,
      recipe: WatermarkRecipe = reviewRecipe(),
      identity = "A",
    ) {
      return req<WatermarkDraftView>(
        `/me/watermark/drafts/${prior?.id ?? randomUUID()}`,
        200,
        write(
          {
            requestId: randomUUID(),
            revision: prior?.revision ?? 0,
            title: `原作${(prior?.revision ?? 0) + 1}`,
            status: "draft",
            recipe,
          },
          "PUT",
        ),
        identity,
      );
    }
    async function review(
      row: WatermarkDraftView,
      approve = true,
      identity = "A",
    ) {
      let result = await req<WatermarkReviewSummary>(
        "/me/watermark/reviews",
        201,
        write({
          id: randomUUID(),
          draftId: row.id,
          draftRevision: row.revision,
          description: `固定说明${row.revision}`,
        }),
        identity,
      );
      if (approve)
        result = await req<WatermarkReviewSummary>(
          `${reviewPath}/${result.id}/decision`,
          200,
          write(
            {
              requestId: randomUUID(),
              revision: result.revision,
              outcome: "approved",
              reason: "",
            },
            "PUT",
          ),
        );
      return result;
    }
    const edit = (
      row: WatermarkProductView,
      overrides: Record<string, unknown> = {},
    ) => ({
      requestId: randomUUID(),
      revision: row.revision,
      title: row.title,
      description: row.description,
      status: row.status,
      ...overrides,
    });
    let current: WatermarkDraftView,
      firstReview: WatermarkReviewSummary,
      product: WatermarkProductView,
      createInput: { id: string; reviewId: string };
    let materialId = "";
    await t.test("session, role, origin and strict input guards", async () => {
      await req(path, 401, {}, "guest");
      await req(path, 401, {}, "A");
      for (const role of ["owner", "viewer"] as const) {
        const response = await raw(
          "/admin/auth/login",
          write({
            username: admins[role].username,
            password: ADMIN_TEST_PASSWORD,
          }),
          "guest",
        );
        assert.equal(response.status, 200);
        const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
        if (role === "owner") owner = cookie;
        else viewer = cookie;
      }
      await req(path, 200, {}, "viewer");
      const input = { id: randomUUID(), reviewId: randomUUID() };
      await req(path, 403, write(input), "viewer");
      const wrongOrigin = write(input);
      wrongOrigin.headers.origin = "https://invalid.test";
      await req(path, 403, wrongOrigin);
      for (const extra of [
        { price: 10 },
        { status: "published" },
        { id: "bad" },
        { userId: a.id },
      ])
        await req(path, 400, write({ ...input, ...extra }));
      for (const q of [
        "page=0",
        "pageSize=51",
        "status=published",
        "draftId=bad",
        "unknown=1",
      ])
        await req(`${path}?${q}`, 400);
      await req(path, 404, write(input));
    });
    await t.test(
      "only approved reviews create products; concurrent identical creates yield one receipt and audit",
      async () => {
        const image = await sharp({
          create: { width: 24, height: 16, channels: 4, background: "red" },
        })
          .png()
          .toBuffer();
        materialId = randomUUID();
        const form = new FormData();
        form.append("file", new Blob([image]), "test.png");
        await req(
          `/me/watermark/materials/${materialId}`,
          200,
          { method: "PUT", body: form },
          "A",
        );
        current = await draft(
          undefined,
          reviewRecipe(`wm-asset:${materialId}`),
        );
        firstReview = await review(current, false);
        createInput = { id: randomUUID(), reviewId: firstReview.id };
        await req(path, 409, write(createInput));
        firstReview = await req(
          `${reviewPath}/${firstReview.id}/decision`,
          200,
          write(
            {
              requestId: randomUUID(),
              revision: firstReview.revision,
              outcome: "approved",
              reason: "",
            },
            "PUT",
          ),
        );
        const results = await Promise.all([
          req<WatermarkProductView>(path, 201, write(createInput)),
          req<WatermarkProductView>(path, 201, write(createInput)),
        ]);
        assert.deepEqual(results[0], results[1]);
        product = results[0]!;
        assert.equal(product.versionCount, 1);
        assert.equal(product.versions[0]!.draftRevision, 1);
        assert.equal(product.title, "原作1");
        assert.equal(
          await prisma.watermarkProduct.count({
            where: { draftId: current.id },
          }),
          1,
        );
        assert.equal(
          await prisma.watermarkProductReceipt.count({
            where: { productId: product.id },
          }),
          1,
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: product.id, action: "watermark-product.create" },
          }),
          1,
        );
        await req(path, 409, write({ ...createInput, id: randomUUID() }));
        await req(
          path,
          409,
          write({ ...createInput, reviewId: (await review(await draft())).id }),
        );
        const response = await raw(`${path}/${product.id}`, {}, "viewer");
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(
          (
            await req(
              `${path}?draftId=${current.id}&q=${encodeURIComponent("原作")}`,
            )
          ).total,
          1,
        );
        assert.equal(
          (await req(`${reviewPath}?draftId=${current.id}&status=approved`))
            .total,
          1,
        );
        assert.equal(
          (
            await req(
              `/me/watermark/reviews?draftId=${current.id}`,
              200,
              {},
              "B",
            )
          ).total,
          0,
        );
      },
    );
    await t.test(
      "private version preview remains bound to approved recipe and permitted materials",
      async () => {
        const preview = await req<WatermarkProductVersionView>(
          `${path}/${product.id}/versions/${product.latestVersionId}`,
          200,
          {},
          "viewer",
        );
        assert.equal(
          preview.review.sourceRevisionId,
          firstReview.sourceRevisionId,
        );
        assert.deepEqual(preview.review.recipe, current.recipe);
        const image = await raw(
          `${reviewPath}/${firstReview.id}/materials/${materialId}`,
          {},
          "viewer",
        );
        assert.equal(image.status, 200);
        assert.equal(image.headers.get("content-type"), "image/webp");
        await req(
          `${reviewPath}/${firstReview.id}/materials/${randomUUID()}`,
          404,
          {},
          "viewer",
        );
        await req(
          `${path}/${randomUUID()}/versions/${product.latestVersionId}`,
          404,
        );
        await req(`${path}/${product.id}/versions/${randomUUID()}`, 404);
        await req(
          `${path}/${product.id}/versions/${product.latestVersionId}`,
          401,
          {},
          "B",
        );
      },
    );
    await t.test(
      "metadata mutations use durable receipts; later saves do not overwrite original retry results or immutable version text",
      async () => {
        const initial = product,
          body = edit(product, {
            title: "商品展示名",
            description: "商品筹备文案",
          });
        const copies = await Promise.all([
          req<WatermarkProductView>(
            `${path}/${product.id}`,
            200,
            write(body, "PUT"),
          ),
          req<WatermarkProductView>(
            `${path}/${product.id}`,
            200,
            write(body, "PUT"),
          ),
        ]);
        assert.deepEqual(copies[0], copies[1]);
        product = copies[0]!;
        assert.equal(product.revision, initial.revision + 1);
        const later = await req<WatermarkProductView>(
          `${path}/${product.id}`,
          200,
          write(edit(product, { title: "再次编辑" }), "PUT"),
        );
        assert.deepEqual(
          await req(`${path}/${product.id}`, 200, write(body, "PUT")),
          product,
        );
        assert.equal(
          (await req<WatermarkProductView>(`${path}/${product.id}`)).revision,
          later.revision,
        );
        product = later;
        await req(
          `${path}/${product.id}`,
          409,
          write({ ...body, title: "同编号不同内容" }, "PUT"),
        );
        await req(`${path}/${product.id}`, 409, write(edit(initial), "PUT"));
        await req(
          `${path}/${product.id}`,
          400,
          write(edit(product, { title: " " }), "PUT"),
        );
        await req(
          `${path}/${product.id}`,
          400,
          write(edit(product, { price: 1 }), "PUT"),
        );
        assert.equal(product.versions[0]!.title, "原作1");
        assert.equal(product.versions[0]!.description, "固定说明1");
        const audit = await prisma.adminAuditLog.findFirstOrThrow({
          where: { targetId: product.id, action: "watermark-product.update" },
          orderBy: { createdAt: "desc" },
        });
        const details = audit.details as any;
        assert.equal(details.before.title, "商品展示名");
        assert.equal(details.after.title, "再次编辑");
      },
    );
    await t.test(
      "concurrent distinct revisions conflict rather than overwrite each other",
      async () => {
        const results = await Promise.all([
          raw(
            `${path}/${product.id}`,
            write(edit(product, { title: "编辑一" }), "PUT"),
          ),
          raw(
            `${path}/${product.id}`,
            write(edit(product, { title: "编辑二" }), "PUT"),
          ),
        ]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
        product = await req(`${path}/${product.id}`);
      },
    );
    await t.test(
      "same-author same-draft newer approved source appends without changing old versions",
      async () => {
        const original = await req<WatermarkProductVersionView>(
          `${path}/${product.id}/versions/${product.latestVersionId}`,
        );
        current = await draft(current);
        const second = await review(current);
        const body = {
          requestId: randomUUID(),
          revision: product.revision,
          reviewId: second.id,
        };
        const results = await Promise.all([
          req<WatermarkProductView>(
            `${path}/${product.id}/versions`,
            201,
            write(body),
          ),
          req<WatermarkProductView>(
            `${path}/${product.id}/versions`,
            201,
            write(body),
          ),
        ]);
        assert.deepEqual(results[0], results[1]);
        product = results[0]!;
        assert.equal(product.versionCount, 2);
        assert.equal(product.versions[0]!.draftRevision, 2);
        assert.deepEqual(
          await req(`${path}/${product.id}/versions/${original.id}`),
          original,
        );
        current = await draft(current);
        await review(current);
        assert.deepEqual(
          await req(`${path}/${product.id}/versions/${original.id}`),
          original,
        );
        await req(
          `${path}/${product.id}/versions`,
          409,
          write({
            ...body,
            requestId: randomUUID(),
            revision: product.revision,
          }),
        );
        await req(
          `${path}/${product.id}/versions`,
          409,
          write({
            ...body,
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: firstReview.id,
          }),
        );
        const foreign = await review(
          await draft(undefined, reviewRecipe(), "B"),
          true,
          "B",
        );
        await req(
          `${path}/${product.id}/versions`,
          409,
          write({
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: foreign.id,
          }),
        );
        const other = await review(await draft());
        await req(
          `${path}/${product.id}/versions`,
          409,
          write({
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: other.id,
          }),
        );
        const pending = await review(await draft(), false);
        await req(
          `${path}/${product.id}/versions`,
          409,
          write({
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: pending.id,
          }),
        );
      },
    );
    await t.test(
      "archiving blocks new versions; restoration preserves source and durable retry semantics",
      async () => {
        const archived = await req<WatermarkProductView>(
          `${path}/${product.id}`,
          200,
          write(edit(product, { status: "archived" }), "PUT"),
        );
        const third = await prisma.watermarkReview.findFirstOrThrow({
          where: { source: { draftId: current.id, revision: 3 } },
        });
        const body = {
          requestId: randomUUID(),
          revision: archived.revision,
          reviewId: third.id,
        };
        await req(`${path}/${product.id}/versions`, 409, write(body));
        product = await req(
          `${path}/${product.id}`,
          200,
          write(edit(archived, { status: "draft" }), "PUT"),
        );
        product = await req(
          `${path}/${product.id}/versions`,
          201,
          write({ ...body, revision: product.revision }),
        );
        assert.equal(product.versionCount, 3);
        assert.deepEqual(
          await req(path, 201, write(createInput)),
          await prisma.watermarkProductReceipt
            .findUniqueOrThrow({
              where: {
                productId_requestId: {
                  productId: product.id,
                  requestId: product.id,
                },
              },
            })
            .then((r) => r.result),
        );
      },
    );
    await t.test(
      "review version ordering cannot be reversed even when older review was never added",
      async () => {
        let d = await draft();
        const older = await review(d);
        d = await draft(d);
        const newer = await review(d);
        const p = await req<WatermarkProductView>(
          path,
          201,
          write({ id: randomUUID(), reviewId: newer.id }),
        );
        await req(
          `${path}/${p.id}/versions`,
          409,
          write({
            requestId: randomUUID(),
            revision: p.revision,
            reviewId: older.id,
          }),
        );
        assert.equal(
          (await req<WatermarkProductView>(`${path}/${p.id}`)).versionCount,
          1,
        );
      },
    );
    await t.test(
      "audit failure rolls back product, version and receipt together and permits exact retry",
      async () => {
        const r = await review(await draft()),
          input = { id: randomUUID(), reviewId: r.id };
        const update = edit(product, { title: "应回滚资料" });
        const newerDraft = await draft(current),
          newer = await review(newerDraft),
          append = {
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: newer.id,
          };
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION fail_product_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'watermark-product.%' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER fail_product_audit BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_product_audit()`,
        );
        try {
          await req(path, 500, write(input));
          await req(`${path}/${product.id}`, 500, write(update, "PUT"));
          await req(`${path}/${product.id}/versions`, 500, write(append));
          assert.equal(
            await prisma.watermarkProduct.count({ where: { id: input.id } }),
            0,
          );
          assert.equal(
            await prisma.watermarkProductReceipt.count({
              where: {
                requestId: {
                  in: [input.id, update.requestId as string, append.requestId],
                },
              },
            }),
            0,
          );
          assert.equal(
            await prisma.watermarkProductVersion.count({
              where: { reviewId: { in: [r.id, newer.id] } },
            }),
            0,
          );
          assert.deepEqual(await req(`${path}/${product.id}`), product);
        } finally {
          await prisma.$executeRawUnsafe(
            'DROP TRIGGER fail_product_audit ON "AdminAuditLog"',
          );
          await prisma.$executeRawUnsafe("DROP FUNCTION fail_product_audit()");
        }
        await req(path, 201, write(input));
        product = await req(
          `${path}/${product.id}/versions`,
          201,
          write(append),
        );
      },
    );
    await t.test(
      "internal preparation cannot publish catalog content, sell or issue entitlements",
      async () => {
        const catalog = await req("/catalog/home", 200, {}, "guest");
        assert.ok(!JSON.stringify(catalog).includes(product.id));
        assert.equal(
          await prisma.entitlement.count({ where: { userId: { in: ids } } }),
          0,
        );
        assert.equal(
          await prisma.product.count({ where: { id: product.id } }),
          0,
        );
        await req(`/watermark-products/${product.id}`, 404, {}, "A");
        await req(
          `${path}/${product.id}`,
          403,
          write(edit(product), "PUT"),
          "viewer",
        );
        await req(
          `${path}/${product.id}/versions`,
          403,
          write({
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: firstReview.id,
          }),
          "viewer",
        );
      },
    );
    await t.test(
      "owner role changes and inactive author status are rechecked before receipt replay",
      async () => {
        await prisma.adminAccount.update({
          where: { id: admins.owner.id },
          data: { role: "viewer" },
        });
        try {
          await assert.rejects(
            products.create(admins.owner.id, createInput),
            (e: any) => e.getStatus?.() === 403,
          );
        } finally {
          await prisma.adminAccount.update({
            where: { id: admins.owner.id },
            data: { role: "owner" },
          });
        }
        await prisma.user.update({
          where: { id: a.id },
          data: { deletedAt: new Date() },
        });
        const inactive = await req<WatermarkProductView>(
          `${path}/${product.id}`,
          200,
          {},
          "viewer",
        );
        assert.equal(inactive.author.active, false);
        await req(path, 409, write(createInput));
        await req(
          `${path}/${product.id}/versions/${product.latestVersionId}`,
          404,
          {},
          "viewer",
        );
        await req(
          `${path}/${product.id}`,
          409,
          write(
            edit(product, { status: "archived", title: "已注销仍修改" }),
            "PUT",
          ),
        );
        await req(`${path}/${product.id}`, 409, write(edit(product), "PUT"));
        product = await req(
          `${path}/${product.id}`,
          200,
          write(edit(product, { status: "archived" }), "PUT"),
        );
        assert.equal(product.status, "archived");
        await req(
          `${path}/${product.id}`,
          409,
          write(edit(product, { status: "draft" }), "PUT"),
        );
        await req(
          `${path}/${product.id}/versions`,
          409,
          write({
            requestId: randomUUID(),
            revision: product.revision,
            reviewId: firstReview.id,
          }),
        );
      },
    );
  },
);
