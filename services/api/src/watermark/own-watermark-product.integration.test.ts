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
  WatermarkRenderClaim,
  WatermarkRenderSummary,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import { createOwnWatermarkProductFixture } from "../testing/own-watermark-product-fixture";
import {
  startTestRenderWorker,
  TEST_RENDER_WORKER_KEY,
} from "../testing/render-worker-fixture";
import { ObjectStorage } from "../storage/object-storage";
import { WatermarkDraftService } from "./watermark-draft.service";

// No mock API, renderer, storage or authorization: only deterministic race barriers.
test(
  "PostgreSQL + HTTP + real Worker: author trials preserve approved product versions",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 120_000,
  },
  async (t) => {
    const objectStore = await createObjectStoreFixture();
    Object.assign(process.env, objectStore.env, {
      WATERMARK_WORKER_TOKEN: TEST_RENDER_WORKER_KEY,
    });
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const users = await Promise.all(
      ["A", "B", "C", "D"].map((n) =>
        prisma.user.create({ data: { nickname: `固定版本作者${n}` } }),
      ),
    );
    const ids = users.map((u) => u.id);
    const fixtures: Awaited<
      ReturnType<typeof createOwnWatermarkProductFixture>
    >[] = [];
    let worker: Awaited<ReturnType<typeof startTestRenderWorker>> | undefined;
    t.after(async () => {
      try {
        await worker?.cleanup();
        await app.close();
        for (const fixture of fixtures.reverse()) await fixture.cleanup();
        await prisma.watermarkMaterial.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.refreshSession.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      } finally {
        await prisma.$disconnect();
        await objectStore.cleanup();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const origin = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    const jwt = app.get(JwtService),
      storage = app.get(ObjectStorage),
      drafts = app.get(WatermarkDraftService);
    const tokens = users.map((u) => jwt.sign({ sub: u.id, typ: "access" }));
    const write = (data: unknown, method = "POST"): RequestInit => ({
      method,
      body: JSON.stringify(data),
      headers: { "content-type": "application/json" },
    });
    const raw = (path: string, init: RequestInit = {}, actor = 0) =>
      fetch(origin + "/api" + path, {
        ...init,
        headers: {
          ...(actor >= 0
            ? { authorization: `Bearer ${tokens[actor]}` }
            : actor === -2
              ? { "x-lumio-worker-key": TEST_RENDER_WORKER_KEY }
              : {}),
          ...init.headers,
        },
      });
    async function req<T = any>(
      path: string,
      status = 200,
      init: RequestInit = {},
      actor = 0,
    ): Promise<T> {
      const response = await raw(path, init, actor),
        data = await response.json();
      assert.equal(response.status, status, `${path}: ${JSON.stringify(data)}`);
      return data as T;
    }
    const basePng = await sharp({
      create: { width: 160, height: 240, channels: 4, background: "#222222" },
    })
      .png()
      .toBuffer();
    const logoPng = await sharp({
      create: { width: 48, height: 32, channels: 4, background: "#00ff00" },
    })
      .png()
      .toBuffer();
    async function upload(actor: number, bytes = basePng) {
      const id = randomUUID(),
        form = new FormData();
      form.append(
        "file",
        new Blob([bytes], { type: "image/png" }),
        "input.png",
      );
      await req(
        `/me/watermark/materials/${id}`,
        200,
        { method: "PUT", body: form },
        actor,
      );
      return id;
    }
    for (const user of users)
      fixtures.push(await createOwnWatermarkProductFixture(prisma, user.id));
    const [a, b, c, d] = fixtures as [
      (typeof fixtures)[number],
      (typeof fixtures)[number],
      (typeof fixtures)[number],
      (typeof fixtures)[number],
    ];
    // The real image decoder admits only a bounded number of concurrent uploads.
    // Fixture setup is sequential; concurrency is exercised only by the journeys below.
    const baseMaterials: string[] = [],
      logos: string[] = [];
    for (let i = 0; i < users.length; i++) {
      baseMaterials.push(await upload(i));
      logos.push(await upload(i, logoPng));
    }
    const products = "/me/watermark/products",
      renders = "/me/watermark/renders",
      internal = "/internal/watermark-render";
    const versionPath = (f = a, versionId: string = f.versionId) =>
      `${products}/${f.productId}/versions/${versionId}`;
    const body = (actor = 0) => ({
      id: randomUUID(),
      inputMaterialId: baseMaterials[actor]!,
      slotValues: {
        [a.slots.text]: "HTTP fixed version",
        [a.slots.logo]: `wm-asset:${logos[actor]}`,
      },
    });
    const create = (value = body(), f = a, actor = 0, status = 201) =>
      req<WatermarkRenderSummary>(
        `${versionPath(f)}/renders`,
        status,
        write(value),
        actor,
      );
    const get = (id: string, actor = 0) =>
      req<WatermarkRenderSummary>(`${renders}/${id}`, 200, {}, actor);
    const change = async (
      id: string,
      action: string,
      status = 200,
      actor = 0,
      requestId = randomUUID(),
    ) =>
      req<WatermarkRenderSummary>(
        `${renders}/${id}/${action}`,
        status,
        write({ requestId, revision: (await get(id, actor)).revision }),
        actor,
      );
    const claim = async () =>
      (
        await req<{ job: WatermarkRenderClaim | null }>(
          `${internal}/claim`,
          200,
          write({ workerId: randomUUID() }),
          -2,
        )
      ).job;
    const leaseWrite = (job: WatermarkRenderClaim, data: unknown = {}) => {
      const init = write(data);
      return {
        ...init,
        headers: { ...init.headers, "x-lumio-render-lease": job.leaseToken },
      };
    };
    const complete = (job: WatermarkRenderClaim) => {
      const form = new FormData();
      form.append(
        "file",
        new Blob([basePng], { type: "image/png" }),
        "result.png",
      );
      return raw(
        `${internal}/${job.id}/complete`,
        {
          method: "POST",
          body: form,
          headers: { "x-lumio-render-lease": job.leaseToken },
        },
        -2,
      );
    };
    const auditCount = (id: string, action: string) =>
      prisma.adminAuditLog.count({
        where: { targetId: id, action: `watermark-render.${action}` },
      });
    // A failed assertion must not leave jobs for the next case's global worker claim.
    // Close only this test's worker and cancel synthetic authors' work through the real API.
    t.afterEach(async () => {
      await worker?.cleanup();
      worker = undefined;
      const pending = await prisma.watermarkRenderJob.findMany({
        where: {
          userId: { in: ids },
          user: { deletedAt: null },
          status: { in: ["queued", "running"] },
        },
        select: { id: true, userId: true },
      });
      for (const job of pending)
        await change(job.id, "cancel", 200, ids.indexOf(job.userId));
    });
    let v2!: Awaited<ReturnType<typeof a.addVersion>>;
    await t.test(
      "owner-only metadata, real version pagination, strict bodies and private inputs",
      async () => {
        await req(products, 401, {}, -1);
        assert.equal((await req(products)).total, 1);
        await req(`${products}/${a.productId}`, 404, {}, 1);
        await req(versionPath(), 404, {}, 1);
        await req(`${products}?userId=${users[1]!.id}`, 400);
        const response = await raw(versionPath());
        assert.match(response.headers.get("cache-control") ?? "", /no-store/);
        const metadata = (await response.json()) as Record<string, unknown> & {
          slots: { id: string }[];
        };
        assert.equal(metadata.canRender, true);
        assert.deepEqual(
          metadata.slots.map((s: { id: string }) => s.id),
          [a.slots.text, a.slots.logo],
        );
        for (const key of [
          "recipe",
          "doc",
          "objectKey",
          "price",
          "license",
          "materialIds",
        ])
          assert.equal(key in metadata, false);
        await req(
          `${versionPath()}/renders`,
          400,
          write({ ...body(), userId: users[1]!.id }),
        );
        await req(
          `${versionPath()}/renders`,
          400,
          write({ ...body(), draftId: a.draftId }),
        );
        await create(
          { ...body(), inputMaterialId: baseMaterials[1]! },
          a,
          0,
          400,
        );
        await create(
          {
            ...body(),
            slotValues: {
              [a.slots.text]: "foreign",
              [a.slots.logo]: `wm-asset:${logos[1]}`,
            },
          },
          a,
          0,
          400,
        );
        await create(body(1), a, 1, 404);
        await req(`${versionPath(a, b.versionId)}/renders`, 404, write(body()));
        v2 = await a.addVersion();
        assert.equal(v2.sourceRevisionId, a.currentRevisionId);
        assert.equal(
          (
            await prisma.watermarkDraft.findUniqueOrThrow({
              where: { id: a.draftId },
            })
          ).revision,
          2,
        );
        const first = await req(
          `${products}/${a.productId}/versions?page=1&pageSize=1`,
        );
        const second = await req(
          `${products}/${a.productId}/versions?page=2&pageSize=1`,
        );
        assert.equal(first.total, 2);
        assert.equal(first.items[0].id, v2.versionId);
        assert.equal(second.items[0].id, a.versionId);
        await req(`${products}/${a.productId}/versions?pageSize=51`, 400);
      },
    );
    await t.test(
      "concurrent idempotency is source-bound and legacy drafts remain current-only",
      async () => {
        const input = body();
        const results = await Promise.all([create(input), create(input)]);
        assert.equal(results[0]!.id, results[1]!.id);
        assert.deepEqual(results[0]!.sourceProduct, {
          id: a.productId,
          versionId: a.versionId,
          version: 1,
          title: a.title,
        });
        assert.equal(await auditCount(input.id, "create"), 1);
        assert.equal(
          await prisma.watermarkRenderInput.count({
            where: { jobId: input.id },
          }),
          2,
        );
        await req(`${versionPath(a, v2.versionId)}/renders`, 409, write(input));
        await req(
          renders,
          409,
          write({ ...input, draftId: a.draftId, draftRevision: 1 }),
        );
        await req(
          renders,
          409,
          write({ ...body(), draftId: a.draftId, draftRevision: 1 }),
        );
        const legacyInput = { ...body(), draftId: a.draftId, draftRevision: 2 };
        const legacy = await req<WatermarkRenderSummary>(
          renders,
          201,
          write(legacyInput),
        );
        assert.equal(legacy.sourceProduct, null);
        await req(
          `${versionPath()}/renders`,
          409,
          write({
            id: legacyInput.id,
            inputMaterialId: legacyInput.inputMaterialId,
            slotValues: legacyInput.slotValues,
          }),
        );
        await change(input.id, "cancel");
        await change(legacy.id, "cancel");
      },
    );
    await t.test(
      "version and original source/author are enforced by actual database composite keys",
      async () => {
        const job = await create();
        await assert.rejects(
          prisma.watermarkRenderJob.update({
            where: { id: job.id },
            data: { productVersionId: v2.versionId },
          }),
          (e: unknown) => (e as { code?: string }).code === "P2003",
        );
        await assert.rejects(
          prisma.watermarkRenderJob.update({
            where: { id: job.id },
            data: {
              productVersionId: b.versionId,
              sourceRevisionId: b.sourceRevisionId,
            },
          }),
          (e: unknown) => (e as { code?: string }).code === "P2003",
        );
        const row = await prisma.watermarkRenderJob.findUniqueOrThrow({
          where: { id: job.id },
        });
        assert.equal(row.productVersionId, a.versionId);
        assert.equal(row.sourceRevisionId, a.sourceRevisionId);
        await change(job.id, "cancel");
      },
    );
    await t.test(
      "audit failure rolls back job/material binding and the same request is retryable",
      async () => {
        const input = body();
        await prisma.$executeRawUnsafe(
          "CREATE FUNCTION fail_product_trial_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'watermark-render.create' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$",
        );
        await prisma.$executeRawUnsafe(
          'CREATE TRIGGER fail_product_trial_audit BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_product_trial_audit()',
        );
        try {
          await create(input, a, 0, 500);
          assert.equal(
            await prisma.watermarkRenderJob.count({ where: { id: input.id } }),
            0,
          );
          assert.equal(
            await prisma.watermarkRenderInput.count({
              where: { jobId: input.id },
            }),
            0,
          );
          assert.equal(await auditCount(input.id, "create"), 0);
        } finally {
          await prisma.$executeRawUnsafe(
            'DROP TRIGGER IF EXISTS fail_product_trial_audit ON "AdminAuditLog"',
          );
          await prisma.$executeRawUnsafe(
            "DROP FUNCTION IF EXISTS fail_product_trial_audit()",
          );
        }
        await create(input);
        await change(input.id, "cancel");
      },
    );
    await t.test(
      "archive rejects new work and failed retries but accepted lease is recovered and real Worker renders fixed v1",
      async () => {
        const failed = await create();
        for (let attempt = 0; attempt < 3; attempt++) {
          const failedLease = (await claim())!;
          assert.equal(failedLease.id, failed.id);
          await req(
            `${internal}/${failed.id}/fail`,
            200,
            leaseWrite(failedLease, { code: "renderer_failed" }),
            -2,
          );
          await prisma.watermarkRenderJob.update({
            where: { id: failed.id },
            data: { availableAt: new Date(0) },
          });
        }
        assert.equal((await get(failed.id)).status, "failed");
        const input = body(),
          queued = await create(input),
          stale = (await claim())!;
        assert.equal(stale.id, queued.id);
        await prisma.watermarkRenderJob.update({
          where: { id: stale.id },
          data: { leaseUntil: new Date(0) },
        });
        await prisma.watermarkProduct.update({
          where: { id: a.productId },
          data: { status: "archived", title: "归档后改标题" },
        });
        assert.equal((await req(versionPath())).canRender, false);
        await create(body(), a, 0, 409);
        await change(failed.id, "retry", 409);
        assert.equal((await create(input)).id, queued.id);
        worker = await startTestRenderWorker(origin);
        const deadline = Date.now() + 25_000;
        let rendered = await get(queued.id);
        while (rendered.status !== "succeeded" && Date.now() < deadline) {
          assert.notEqual(
            rendered.status,
            "failed",
            `real Worker failed: ${rendered.errorCode}`,
          );
          await new Promise((resolve) => setTimeout(resolve, 100));
          rendered = await get(queued.id);
        }
        assert.equal(rendered.status, "succeeded");
        assert.equal(rendered.attempts, 2);
        assert.equal(rendered.sourceProduct?.title, a.title);
        await worker.cleanup();
        worker = undefined;
        await req(
          `${internal}/${stale.id}/heartbeat`,
          409,
          leaseWrite(stale),
          -2,
        );
        assert.equal((await complete(stale)).status, 409);
        const response = await raw(`${renders}/${queued.id}/content`);
        assert.equal(response.status, 200);
        assert.match(response.headers.get("cache-control") ?? "", /no-store/);
        const image = await sharp(Buffer.from(await response.arrayBuffer()))
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const pixel = (x: number, y: number) =>
          Array.from(
            image.data.subarray(
              (y * image.info.width + x) * 3,
              (y * image.info.width + x) * 3 + 3,
            ),
          );
        assert.deepEqual([image.info.width, image.info.height], [160, 240]);
        assert.deepEqual(pixel(40, 60), [255, 0, 0]);
        assert.deepEqual(pixel(120, 60), [0, 255, 0]);
        assert.deepEqual(pixel(0, 0), [34, 34, 34]);
        const stored = await prisma.watermarkRenderJob.findUniqueOrThrow({
          where: { id: queued.id },
          include: { source: true },
        });
        assert.deepEqual(stored.source.recipe, a.v1Recipe);
        assert.deepEqual(
          (
            await prisma.watermarkDraft.findUniqueOrThrow({
              where: { id: a.draftId },
            })
          ).recipe,
          a.v2Recipe,
        );
        await req(`${renders}/${queued.id}`, 404, {}, 1);
        await req(`${renders}/${queued.id}/content`, 404, {}, 1);
        await prisma.watermarkProduct.update({
          where: { id: a.productId },
          data: { status: "draft" },
        });
        const retry = await change(failed.id, "retry");
        assert.equal(retry.status, "queued");
        await change(retry.id, "cancel");
      },
    );
    await t.test(
      "archival during preflight is rechecked transactionally before enqueue",
      async () => {
        const original = drafts.readMaterial.bind(drafts),
          input = body();
        let release!: () => void,
          entered!: () => void,
          first = true;
        const hold = new Promise<void>((resolve) => {
            release = resolve;
          }),
          arrived = new Promise<void>((resolve) => {
            entered = resolve;
          });
        drafts.readMaterial = async (...args) => {
          const result = await original(...args);
          if (first) {
            first = false;
            entered();
            await hold;
          }
          return result;
        };
        try {
          const pending = create(input, a, 0, 409);
          await arrived;
          await prisma.watermarkProduct.update({
            where: { id: a.productId },
            data: { status: "archived" },
          });
          release();
          await pending;
          assert.equal(
            await prisma.watermarkRenderJob.count({ where: { id: input.id } }),
            0,
          );
        } finally {
          release();
          drafts.readMaterial = original;
          await prisma.watermarkProduct.update({
            where: { id: a.productId },
            data: { status: "draft" },
          });
        }
      },
    );
    await t.test(
      "account deletion during input verification cannot enqueue or revive author access",
      async () => {
        const original = drafts.readMaterial.bind(drafts),
          input = body(2);
        let release!: () => void,
          entered!: () => void,
          first = true;
        const hold = new Promise<void>((resolve) => {
            release = resolve;
          }),
          arrived = new Promise<void>((resolve) => {
            entered = resolve;
          });
        drafts.readMaterial = async (...args) => {
          const result = await original(...args);
          if (args[0] === users[2]!.id && first) {
            first = false;
            entered();
            await hold;
          }
          return result;
        };
        try {
          const pending = create(input, c, 2, 401);
          await arrived;
          await req("/auth/account", 200, { method: "DELETE" }, 2);
          release();
          await pending;
          assert.equal(
            await prisma.watermarkRenderJob.count({ where: { id: input.id } }),
            0,
          );
          await req(versionPath(c), 401, {}, 2);
        } finally {
          release();
          drafts.readMaterial = original;
        }
      },
    );
    await t.test(
      "deleted author invalidates worker lease and already-open result delivery",
      async () => {
        const completed = await create(body(3), d, 3),
          done = (await claim())!;
        assert.equal(done.id, completed.id);
        assert.equal((await complete(done)).status, 200);
        const queued = await create(body(3), d, 3),
          running = (await claim())!;
        assert.equal(running.id, queued.id);
        const stored = await prisma.watermarkRenderJob.findUniqueOrThrow({
          where: { id: completed.id },
        });
        const material = await prisma.watermarkMaterial.findUniqueOrThrow({
          where: { id: baseMaterials[3]! },
        });
        const original = storage.readPrivate.bind(storage);
        let release!: () => void,
          entered!: () => void,
          inputEntered!: () => void;
        const hold = new Promise<void>((resolve) => {
            release = resolve;
          }),
          arrived = new Promise<void>((resolve) => {
            entered = resolve;
          }),
          inputArrived = new Promise<void>((resolve) => {
            inputEntered = resolve;
          });
        storage.readPrivate = async (...args) => {
          const result = await original(...args);
          if (args[0] === stored.resultKey) {
            entered();
            await hold;
          }
          if (args[0] === material.objectKey) {
            inputEntered();
            await hold;
          }
          return result;
        };
        try {
          const pending = raw(`${renders}/${completed.id}/content`, {}, 3);
          const lateInput = raw(
            `${internal}/${running.id}/materials/${material.id}`,
            { headers: { "x-lumio-render-lease": running.leaseToken } },
            -2,
          );
          await Promise.all([arrived, inputArrived]);
          await req("/auth/account", 200, { method: "DELETE" }, 3);
          release();
          assert.equal((await pending).status, 401);
          assert.equal((await lateInput).status, 409);
          await req(
            `${internal}/${running.id}/heartbeat`,
            409,
            leaseWrite(running),
            -2,
          );
          assert.equal((await complete(running)).status, 409);
          assert.equal(await claim(), null);
          await req(`${renders}/${completed.id}`, 401, {}, 3);
        } finally {
          release();
          storage.readPrivate = original;
        }
      },
    );
  },
);
