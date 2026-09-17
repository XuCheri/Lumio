import { cleanupWatermarkProducts } from "../testing/watermark-product-fixture";
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import {
  type WatermarkDraftView,
  type WatermarkRecipe,
  type WatermarkReviewSummary,
  type WatermarkReviewView,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import { reviewRecipe } from "../testing/watermark-review-fixture";
import { ObjectStorage } from "../storage/object-storage";

test(
  "PostgreSQL + HTTP + private storage: watermark submission and review",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const objectStore = await createObjectStoreFixture();
    Object.assign(process.env, objectStore.env);
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient(),
      admins = await createAdminFixture(prisma);
    const a = await prisma.user.create({ data: { nickname: "审核作者A" } }),
      b = await prisma.user.create({ data: { nickname: "审核作者B" } });
    const ids = [a.id, b.id];
    t.after(async () => {
      try {
        await app.close();
        await cleanupWatermarkProducts(prisma, ids);
        const rows = await prisma.watermarkReview.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        });
        await prisma.adminAuditLog.deleteMany({
          where: { targetId: { in: rows.map((r) => r.id) } },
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
        await objectStore.cleanup();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002",
      jwt = app.get(JwtService),
      storage = app.get(ObjectStorage);
    const tokenA = jwt.sign({ sub: a.id, typ: "access" }),
      tokenB = jwt.sign({ sub: b.id, typ: "access" });
    let owner = "",
      viewer = "";
    const write = (body: unknown, method = "POST") => ({
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin },
    });
    const raw = (path: string, init: RequestInit = {}, identity = "A") =>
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
      identity = "A",
    ): Promise<T> {
      const response = await raw(path, init, identity),
        data = await response.json();
      assert.equal(response.status, status, `${path}: ${JSON.stringify(data)}`);
      return data as T;
    }
    const prefix = "/me/watermark",
      reviewPath = `${prefix}/reviews`,
      adminPath = "/admin/watermark-reviews";
    async function draft(
      recipe: WatermarkRecipe = reviewRecipe(),
      prior?: WatermarkDraftView,
      identity = "A",
    ) {
      return req<WatermarkDraftView>(
        `${prefix}/drafts/${prior?.id ?? randomUUID()}`,
        200,
        write(
          {
            requestId: randomUUID(),
            revision: prior?.revision ?? 0,
            status: "draft",
            title: "审核流程",
            recipe,
          },
          "PUT",
        ),
        identity,
      );
    }
    async function submit(row: WatermarkDraftView) {
      return req<WatermarkReviewSummary>(
        reviewPath,
        201,
        write({
          id: randomUUID(),
          draftId: row.id,
          draftRevision: row.revision,
          description: "适用于头像及横竖图片",
        }),
      );
    }
    const decision = (
      row: WatermarkReviewSummary,
      outcome: "approved" | "rejected" = "approved",
      reason = "",
    ) => ({ requestId: randomUUID(), revision: row.revision, outcome, reason });
    let current: WatermarkDraftView, review: WatermarkReviewSummary;
    const image = await sharp({
      create: {
        width: 48,
        height: 32,
        channels: 4,
        background: { r: 220, g: 80, b: 100, alpha: 0.6 },
      },
    })
      .png()
      .toBuffer();
    async function upload() {
      const id = randomUUID(),
        form = new FormData();
      form.append("file", new Blob([image]), "original.png");
      await req(`${prefix}/materials/${id}`, 200, {
        method: "PUT",
        body: form,
      });
      return id;
    }
    await t.test(
      "identity, role, origin, input, and inaccessible draft guards",
      async () => {
        await req(reviewPath, 401, {}, "guest");
        await req(adminPath, 401);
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
        current = await draft();
        const input = {
          id: randomUUID(),
          draftId: current.id,
          draftRevision: 1,
          description: "说明",
        };
        await req(reviewPath, 404, write(input), "B");
        for (const extra of [
          { status: "approved" },
          { priceCny: 1 },
          { userId: b.id },
          { draftRevision: 0 },
          { description: " " },
        ])
          await req(reviewPath, 400, write({ ...input, ...extra }));
        for (const q of ["page=0", "pageSize=51", "status=live", "unknown=1"])
          await req(`${reviewPath}?${q}`, 400);
        await req(adminPath, 200, {}, "viewer");
        await req(
          `${adminPath}/${randomUUID()}/decision`,
          403,
          write(decision({ revision: 1 } as WatermarkReviewSummary), "PUT"),
          "viewer",
        );
        const invalidOrigin = write(
          decision({ revision: 1 } as WatermarkReviewSummary),
          "PUT",
        );
        invalidOrigin.headers.origin = "https://invalid.test";
        await req(
          `${adminPath}/${randomUUID()}/decision`,
          403,
          invalidOrigin,
          "owner",
        );
      },
    );
    await t.test(
      "submission retry, immutable source, and current-draft changes are separated",
      async () => {
        const input = {
          id: randomUUID(),
          draftId: current.id,
          draftRevision: current.revision,
          description: "第一份固定说明",
        };
        const results = await Promise.all([
          req<WatermarkReviewSummary>(reviewPath, 201, write(input)),
          req<WatermarkReviewSummary>(reviewPath, 201, write(input)),
        ]);
        assert.equal(results[0]!.id, results[1]!.id);
        review = results[0]!;
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { action: "watermark-review.submit", targetId: review.id },
          }),
          1,
        );
        await req(
          reviewPath,
          409,
          write({ ...input, description: "篡改说明" }),
        );
        const changed = reviewRecipe();
        changed.doc.layers[1]!.name = "新版本私有图层";
        current = await draft(changed, current);
        const frozen = await req<WatermarkReviewView>(
          `${adminPath}/${review.id}`,
          200,
          {},
          "owner",
        );
        assert.equal(frozen.draftRevision, 1);
        assert.equal(frozen.recipe.doc.layers[1]!.name, "原创签名");
        await req(
          reviewPath,
          409,
          write({
            ...input,
            id: randomUUID(),
            draftRevision: current.revision,
          }),
        );
        assert.equal(
          (await req<WatermarkReviewSummary>(reviewPath, 201, write(input))).id,
          review.id,
        );
        await req(`${reviewPath}/${review.id}`, 404, {}, "B");
        assert.equal((await req(reviewPath, 200, {}, "B")).total, 0);
      },
    );
    await t.test(
      "rejection reason, idempotent decision, and approved content grants no sale rights",
      async () => {
        await req(
          `${adminPath}/${review.id}/decision`,
          400,
          write(decision(review, "rejected", "  "), "PUT"),
          "owner",
        );
        const input = decision(review, "rejected", "请完善横图效果");
        const decided = await req<WatermarkReviewSummary>(
          `${adminPath}/${review.id}/decision`,
          200,
          write(input, "PUT"),
          "owner",
        );
        assert.equal(decided.status, "rejected");
        assert.equal(decided.revision, 2);
        await req(
          `${adminPath}/${review.id}/decision`,
          200,
          write(input, "PUT"),
          "owner",
        );
        await req(
          `${adminPath}/${review.id}/decision`,
          409,
          write({ ...input, reason: "不同理由" }, "PUT"),
          "owner",
        );
        assert.equal(
          (await req(`${reviewPath}/${review.id}`)).reason,
          "请完善横图效果",
        );
        const next = await submit(current),
          accepted = await req<WatermarkReviewSummary>(
            `${adminPath}/${next.id}/decision`,
            200,
            write(decision(next), "PUT"),
            "owner",
          );
        assert.equal(accepted.status, "approved");
        assert.equal(await prisma.order.count({ where: { userId: a.id } }), 0);
        assert.equal(
          await prisma.entitlement.count({ where: { userId: a.id } }),
          0,
        );
        await req(
          `${reviewPath}/${next.id}/withdraw`,
          409,
          write({ requestId: randomUUID(), revision: 2 }, "PUT"),
        );
      },
    );
    await t.test(
      "withdrawal races approval: exactly one terminal outcome and one decision audit",
      async () => {
        const pending = await submit(await draft());
        const withdrawal = {
          requestId: randomUUID(),
          revision: pending.revision,
        };
        const results = await Promise.all([
          raw(
            `${adminPath}/${pending.id}/decision`,
            write(decision(pending), "PUT"),
            "owner",
          ),
          raw(`${reviewPath}/${pending.id}/withdraw`, write(withdrawal, "PUT")),
        ]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
        assert.equal(
          await prisma.adminAuditLog.count({
            where: {
              targetId: pending.id,
              action: {
                in: ["watermark-review.approved", "watermark-review.withdrawn"],
              },
            },
          }),
          1,
        );
        const fresh = await submit(await draft());
        const input = { requestId: randomUUID(), revision: 1 };
        await req(
          `${reviewPath}/${fresh.id}/withdraw`,
          200,
          write(input, "PUT"),
        );
        await req(
          `${reviewPath}/${fresh.id}/withdraw`,
          200,
          write(input, "PUT"),
        );
        await req(
          `${adminPath}/${fresh.id}/decision`,
          409,
          write(decision(fresh), "PUT"),
          "owner",
        );
      },
    );
    await t.test(
      "only the submitted version's materials are readable; corruption blocks approval",
      async () => {
        const material = await upload(),
          unrelated = await upload();
        const pending = await submit(
          await draft(reviewRecipe(`wm-asset:${material}`)),
        );
        const response = await raw(
          `${adminPath}/${pending.id}/materials/${material}`,
          {},
          "viewer",
        );
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "no-store");
        const metadata = await sharp(
          Buffer.from(await response.arrayBuffer()),
        ).metadata();
        assert.equal(metadata.width, 48);
        assert.equal(metadata.hasAlpha, true);
        await req(
          `${adminPath}/${pending.id}/materials/${unrelated}`,
          404,
          {},
          "owner",
        );
        await req(`${adminPath}/${pending.id}/materials/${material}`, 401);
        const row = await prisma.watermarkMaterial.findUniqueOrThrow({
          where: { id: material },
        });
        const bytes = await storage.readPrivate(
          row.objectKey,
          row.bytes,
          row.sha256,
          8 * 1024 * 1024,
        );
        await storage.remove(row.objectKey);
        await req(
          `${adminPath}/${pending.id}/decision`,
          503,
          write(decision(pending), "PUT"),
          "owner",
        );
        assert.equal(
          (
            await prisma.watermarkReview.findUniqueOrThrow({
              where: { id: pending.id },
            })
          ).status,
          "pending",
        );
        await storage.putPrivate(row.objectKey, bytes, "image/webp");
        await req(
          `${adminPath}/${pending.id}/decision`,
          200,
          write(decision(pending), "PUT"),
          "owner",
        );
        const unsubmitted = await draft();
        const source = await prisma.watermarkDraftRevision.findUniqueOrThrow({
          where: { draftId_revision: { draftId: unsubmitted.id, revision: 1 } },
        });
        await assert.rejects(
          prisma.watermarkReview.create({
            data: {
              id: randomUUID(),
              userId: b.id,
              sourceRevisionId: source.id,
              description: "伪造归属",
              requestHash: "invalid",
            },
          }),
          (error: any) => error.code === "P2003",
        );
      },
    );
    await t.test(
      "audit failure rolls back submission and review together",
      async () => {
        const fresh = await draft(),
          pending = await submit(await draft());
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION fail_review_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'watermark-review.%' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER fail_review_audit BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_review_audit()`,
        );
        const input = {
            id: randomUUID(),
            draftId: fresh.id,
            draftRevision: 1,
            description: "事务失败后重试",
          },
          decisionInput = decision(pending);
        try {
          await req(reviewPath, 500, write(input));
          assert.equal(
            await prisma.watermarkReview.count({ where: { id: input.id } }),
            0,
          );
          await req(
            `${adminPath}/${pending.id}/decision`,
            500,
            write(decisionInput, "PUT"),
            "owner",
          );
          assert.equal(
            (
              await prisma.watermarkReview.findUniqueOrThrow({
                where: { id: pending.id },
              })
            ).status,
            "pending",
          );
        } finally {
          await prisma.$executeRawUnsafe(
            'DROP TRIGGER fail_review_audit ON "AdminAuditLog"',
          );
          await prisma.$executeRawUnsafe("DROP FUNCTION fail_review_audit()");
        }
        await req(reviewPath, 201, write(input));
        await req(
          `${adminPath}/${pending.id}/decision`,
          200,
          write(decisionInput, "PUT"),
          "owner",
        );
      },
    );
    await t.test(
      "owner revocation during storage verification is rechecked in the decision transaction",
      async () => {
        const material = await upload(),
          pending = await submit(
            await draft(reviewRecipe(`wm-asset:${material}`)),
          );
        const original = storage.readPrivate.bind(storage);
        let release!: () => void, entered!: () => void;
        const arrived = new Promise<void>((resolve) => {
            entered = resolve;
          }),
          hold = new Promise<void>((resolve) => {
            release = resolve;
          });
        storage.readPrivate = async (...args) => {
          entered();
          await hold;
          return original(...args);
        };
        try {
          const result = raw(
            `${adminPath}/${pending.id}/decision`,
            write(decision(pending), "PUT"),
            "owner",
          );
          await arrived;
          await prisma.adminAccount.update({
            where: { id: admins.owner.id },
            data: { role: "viewer" },
          });
          release();
          assert.equal((await result).status, 403);
          assert.equal(
            (
              await prisma.watermarkReview.findUniqueOrThrow({
                where: { id: pending.id },
              })
            ).status,
            "pending",
          );
        } finally {
          release?.();
          storage.readPrivate = original;
          await prisma.adminAccount.update({
            where: { id: admins.owner.id },
            data: { role: "owner" },
          });
        }
      },
    );
    await t.test(
      "deleted authors cannot submit, read, withdraw, or be approved",
      async () => {
        const pending = await submit(await draft());
        await prisma.user.update({
          where: { id: a.id },
          data: { deletedAt: new Date() },
        });
        await req(reviewPath, 401);
        await req(`${reviewPath}/${pending.id}`, 401);
        await req(
          `${adminPath}/${pending.id}/decision`,
          409,
          write(decision(pending), "PUT"),
          "owner",
        );
        await req(`${adminPath}/${pending.id}`, 404, {}, "owner");
      },
    );
  },
);
