import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import {
  compileFlow,
  type WatermarkDraftView,
  type WatermarkRecipe,
  type WatermarkRenderSummary,
  type WatermarkRenderClaim,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import {
  startTestRenderWorker,
  TEST_RENDER_WORKER_KEY,
} from "../testing/render-worker-fixture";
import { ObjectStorage, unsignedObjectUrl } from "../storage/object-storage";
import { WatermarkRenderService } from "./watermark-render.service";

test(
  "PostgreSQL + HTTP + private storage + real Worker: durable watermark renders",
  { skip: !postgresIntegrationEnabled() },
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
    const prisma = new PrismaClient(),
      admins = await createAdminFixture(prisma);
    const a = await prisma.user.create({ data: { nickname: "出图作者A" } });
    const b = await prisma.user.create({ data: { nickname: "出图作者B" } });
    const ids = [a.id, b.id];
    let worker: Awaited<ReturnType<typeof startTestRenderWorker>> | undefined;
    t.after(async () => {
      try {
        await worker?.cleanup();
        await app.close();
        const jobs = await prisma.watermarkRenderJob.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        });
        await prisma.adminAuditLog.deleteMany({
          where: { targetId: { in: jobs.map((j) => j.id) } },
        });
        await prisma.watermarkRenderInput.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.watermarkRenderJob.deleteMany({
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
    const apiOrigin = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    const base = apiOrigin + "/api",
      origin = "http://127.0.0.1:3002";
    const jwt = app.get(JwtService),
      storage = app.get(ObjectStorage),
      service = app.get(WatermarkRenderService);
    const tokens = {
      A: jwt.sign({ sub: a.id, typ: "access" }),
      B: jwt.sign({ sub: b.id, typ: "access" }),
    };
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
            ? { authorization: `Bearer ${tokens[identity]}` }
            : identity === "worker"
              ? { "x-lumio-worker-key": TEST_RENDER_WORKER_KEY }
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
    const path = "/me/watermark/renders",
      internal = "/internal/watermark-render",
      adminPath = "/admin/watermark-renders";
    const image = await sharp({
      create: { width: 96, height: 64, channels: 4, background: "#224466" },
    })
      .png()
      .toBuffer();
    const completedPng = await sharp({
      create: { width: 96, height: 64, channels: 4, background: "#11aa33" },
    })
      .png()
      .toBuffer();
    async function upload(identity = "A") {
      const id = randomUUID(),
        form = new FormData();
      form.append("file", new Blob([image]), "base.png");
      await req(
        `/me/watermark/materials/${id}`,
        200,
        { method: "PUT", body: form },
        identity,
      );
      return id;
    }
    const materialA = await upload(),
      materialB = await upload("B");
    const flow = compileFlow(
      { schemaVersion: 1, canvas: {}, layers: [] },
      {
        id: "sample",
        title: "固定样本",
        sellerId: "test",
        sellerName: "test",
        coverUrl: "",
      },
    );
    const baseLayer = flow.doc.layers[0]!;
    flow.doc.layers.push({
      ...baseLayer,
      id: "red",
      locked: false,
      content: { kind: "shape", shape: "rect", fill: "#ff0000" },
      transform: {
        ...baseLayer.transform,
        parentAnchor: { x: 0.5, y: 0.5 },
        selfAnchor: { x: 0.5, y: 0.5 },
        sizeMode: "shorter_edge",
        sizeRatio: 0.5,
      },
    });
    const recipe: WatermarkRecipe = {
      editorVersion: "1",
      doc: flow.doc,
      slots: flow.slots,
      standardTestSizes: [],
      canvasSize: null,
    };
    async function draft(prior?: WatermarkDraftView, identity = "A") {
      return req<WatermarkDraftView>(
        `/me/watermark/drafts/${prior?.id ?? randomUUID()}`,
        200,
        write(
          {
            requestId: randomUUID(),
            revision: prior?.revision ?? 0,
            title: prior ? "出图后修改的标题" : "不可变出图样本",
            status: "draft",
            recipe,
          },
          "PUT",
        ),
        identity,
      );
    }
    let source = await draft();
    const body = () => ({
      id: randomUUID(),
      draftId: source.id,
      draftRevision: source.revision,
      inputMaterialId: materialA,
      slotValues: {},
    });
    const create = () => req<WatermarkRenderSummary>(path, 201, write(body()));
    const get = (id: string) => req<WatermarkRenderSummary>(`${path}/${id}`);
    const change = (
      id: string,
      action: string,
      payload: unknown,
      status = 200,
      identity = "A",
    ) =>
      req<WatermarkRenderSummary>(
        `${identity === "owner" || identity === "viewer" ? adminPath : path}/${id}/${action}`,
        status,
        write(payload),
        identity,
      );
    const cancel = async (id: string) =>
      change(id, "cancel", {
        requestId: randomUUID(),
        revision: (await get(id)).revision,
      });
    const claim = async () =>
      (
        await req<{ job: WatermarkRenderClaim | null }>(
          `${internal}/claim`,
          200,
          write({ workerId: randomUUID() }),
          "worker",
        )
      ).job;
    const leaseWrite = (lease: string, payload: unknown = {}) => {
      const init = write(payload);
      return {
        ...init,
        headers: { ...init.headers, "x-lumio-render-lease": lease },
      };
    };
    const completeRaw = (job: WatermarkRenderClaim, bytes = completedPng) => {
      const form = new FormData();
      form.append(
        "file",
        new Blob([bytes], { type: "image/png" }),
        "result.png",
      );
      return raw(
        `${internal}/${job.id}/complete`,
        {
          method: "POST",
          body: form,
          headers: { "x-lumio-render-lease": job.leaseToken },
        },
        "worker",
      );
    };
    const expire = (id: string) =>
      prisma.watermarkRenderJob.update({
        where: { id },
        data: { leaseUntil: new Date(0) },
      });
    const auditCount = (id: string, action: string) =>
      prisma.adminAuditLog.count({
        where: { targetId: id, action: `watermark-render.${action}` },
      });

    await t.test(
      "HTTP identities, owner role, strict inputs and own-material constraints",
      async () => {
        await req(path, 401, {}, "guest");
        await req(adminPath, 401);
        await req(`${internal}/claim`, 401, write({ workerId: randomUUID() }));
        await req(
          `${internal}/claim`,
          401,
          {
            ...write({ workerId: randomUUID() }),
            headers: {
              "content-type": "application/json",
              "x-lumio-worker-key": "incorrect",
            },
          },
          "guest",
        );
        for (const role of ["owner", "viewer"] as const) {
          const r = await raw(
            "/admin/auth/login",
            write({
              username: admins[role].username,
              password: ADMIN_TEST_PASSWORD,
            }),
            "guest",
          );
          assert.equal(r.status, 200);
          const cookie = r.headers.get("set-cookie")!.split(";")[0]!;
          if (role === "owner") owner = cookie;
          else viewer = cookie;
        }
        await req(adminPath, 200, {}, "owner");
        await req(adminPath, 403, {}, "viewer");
        for (const extra of [
          { recipe },
          { userId: b.id },
          { entitlementId: randomUUID() },
          { draftRevision: 0 },
          { slotValues: { base: "https://invalid.test" } },
          { slotValues: { unknown: "value" } },
        ])
          await req(path, 400, write({ ...body(), ...extra }));
        await req(path, 400, write({ ...body(), inputMaterialId: materialB }));
        await req(path, 404, write(body()), "B");
        for (const q of ["page=0", "pageSize=51", "status=live", "unknown=1"])
          await req(`${path}?${q}`, 400);
        const config = app.get(ConfigService);
        config.set("WATERMARK_WORKER_TOKEN", "");
        try {
          await req(path, 503, write(body()));
        } finally {
          config.set("WATERMARK_WORKER_TOKEN", TEST_RENDER_WORKER_KEY);
        }
      },
    );
    await t.test(
      "idempotent enqueue, immutable source and public metadata without private references",
      async () => {
        const input = body();
        const results = await Promise.all([
          req<WatermarkRenderSummary>(path, 201, write(input)),
          req<WatermarkRenderSummary>(path, 201, write(input)),
        ]);
        assert.equal(results[0]!.id, results[1]!.id);
        assert.equal(await auditCount(input.id, "create"), 1);
        await req(path, 409, write({ ...input, draftRevision: 999 }));
        await req(`${path}/${input.id}`, 404, {}, "B");
        await req(`${path}/${input.id}/content`, 404, {}, "B");
        await req(`${path}/${input.id}/content`, 409);
        for (const key of [
          "recipe",
          "objectKey",
          "inputMaterialId",
          "leaseToken",
          "resultKey",
          "slotValues",
          "requestHash",
        ])
          assert.equal(key in results[0]!, false);
        assert.equal((await req(path, 200, {}, "B")).total, 0);
        const saved = source;
        source = await draft(source);
        const claimed = (await claim())!;
        assert.equal(claimed.id, input.id);
        assert.deepEqual(claimed.recipe, saved.recipe);
        assert.equal((await get(input.id)).draftRevision, saved.revision);
        assert.equal((await get(input.id)).title, saved.title);
        await cancel(input.id);
      },
    );
    await t.test(
      "exclusive claims, heartbeat, lease and input scope, cancellation invalidates the worker",
      async () => {
        const queued = await create();
        const claims = await Promise.all([claim(), claim()]);
        assert.equal(claims.filter(Boolean).length, 1);
        const job = claims.find(Boolean)!;
        assert.equal(job.id, queued.id);
        await req(`${internal}/${job.id}/heartbeat`, 400, write({}), "worker");
        await req(
          `${internal}/${job.id}/heartbeat`,
          409,
          leaseWrite(randomUUID()),
          "worker",
        );
        const heartbeat = await req(
          `${internal}/${job.id}/heartbeat`,
          200,
          leaseWrite(job.leaseToken),
          "worker",
        );
        assert.ok(Date.parse(heartbeat.leaseUntil) > Date.now());
        const input = await raw(
          `${internal}/${job.id}/materials/${materialA}`,
          { headers: { "x-lumio-render-lease": job.leaseToken } },
          "worker",
        );
        assert.equal(input.status, 200);
        assert.equal(
          (await sharp(Buffer.from(await input.arrayBuffer())).metadata())
            .width,
          96,
        );
        await req(
          `${internal}/${job.id}/materials/${materialB}`,
          404,
          { headers: { "x-lumio-render-lease": job.leaseToken } },
          "worker",
        );
        const running = await get(job.id),
          action = { requestId: randomUUID(), revision: running.revision };
        await change(job.id, "cancel", action, 403, "viewer");
        await req(
          `${adminPath}/${job.id}/cancel`,
          403,
          {
            ...write(action),
            headers: {
              "content-type": "application/json",
              origin: "https://invalid.test",
            },
          },
          "owner",
        );
        await change(job.id, "cancel", action);
        await change(job.id, "cancel", action);
        assert.equal(await auditCount(job.id, "cancel"), 1);
        assert.equal((await completeRaw(job)).status, 409);
        await req(
          `${internal}/${job.id}/heartbeat`,
          409,
          leaseWrite(job.leaseToken),
          "worker",
        );
        assert.equal((await get(job.id)).status, "cancelled");
      },
    );
    await t.test(
      "real child Worker resumes an abandoned claim and produces an owner-only decodable PNG",
      async () => {
        const queued = await create(),
          abandoned = (await claim())!;
        assert.equal(abandoned.id, queued.id);
        await expire(queued.id);
        const entitlements = await prisma.entitlement.count({
          where: { userId: a.id },
        });
        worker = await startTestRenderWorker(apiOrigin);
        try {
          const deadline = Date.now() + 15000;
          while (
            (
              await prisma.watermarkRenderJob.findUniqueOrThrow({
                where: { id: queued.id },
              })
            ).status !== "succeeded"
          ) {
            assert.ok(
              Date.now() < deadline,
              `Worker did not complete: ${worker.output()}`,
            );
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
        } finally {
          await worker.cleanup();
          worker = undefined;
        }
        const done = await get(queued.id);
        assert.equal(done.attempts, 2);
        assert.equal(done.status, "succeeded");
        const response = await raw(`${path}/${queued.id}/content`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(response.headers.get("content-type"), "image/png");
        const png = Buffer.from(await response.arrayBuffer());
        assert.equal(png.length, done.resultBytes);
        const { data, info } = await sharp(png)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        assert.deepEqual([info.width, info.height], [96, 64]);
        const pixel = (x: number, y: number) => [
          ...data.subarray(
            (y * info.width + x) * 3,
            (y * info.width + x) * 3 + 3,
          ),
        ];
        assert.deepEqual(pixel(48, 32), [255, 0, 0]);
        const material = await prisma.watermarkMaterial.findUniqueOrThrow({
          where: { id: materialA },
        });
        const original = await storage.readPrivate(
          material.objectKey,
          material.bytes,
          material.sha256,
          8 * 1024 * 1024,
        );
        const rawOriginal = await sharp(original)
          .removeAlpha()
          .raw()
          .toBuffer();
        assert.deepEqual(pixel(0, 0), [...rawOriginal.subarray(0, 3)]);
        await req(`${path}/${queued.id}/content`, 404, {}, "B");
        await req(`${path}/${queued.id}/content`, 401, {}, "guest");
        const stored = await prisma.watermarkRenderJob.findUniqueOrThrow({
          where: { id: queued.id },
        });
        const anonymous = await fetch(
          unsignedObjectUrl(objectStore.config, stored.resultKey!),
        );
        assert.equal(anonymous.status, 403);
        await anonymous.body?.cancel();
        assert.equal(
          await prisma.entitlement.count({ where: { userId: a.id } }),
          entitlements,
        );
        assert.equal((await completeRaw(abandoned)).status, 409);
        await storage.putPrivate(
          stored.resultKey!,
          Buffer.alloc(stored.resultBytes!, 1),
          "image/png",
        );
        await req(`${path}/${queued.id}/content`, 503);
        await storage.putPrivate(stored.resultKey!, png, "image/png");
      },
    );
    await t.test(
      "expired leases exhaust three attempts; manual retry and owner role are checked transactionally",
      async () => {
        const queued = await create();
        for (let n = 0; n < 3; n++) {
          const job = (await claim())!;
          assert.equal(job.id, queued.id);
          await expire(job.id);
        }
        assert.equal(await claim(), null);
        let failed = await get(queued.id);
        assert.equal(failed.status, "failed");
        assert.equal(failed.errorCode, "attempts_exhausted");
        const action = { requestId: randomUUID(), revision: failed.revision };
        await prisma.adminAccount.update({
          where: { id: admins.owner.id },
          data: { role: "viewer" },
        });
        try {
          await assert.rejects(
            service.adminChange(queued.id, admins.owner.id, "retry", action),
            (e: any) => e.getStatus() === 403,
          );
        } finally {
          await prisma.adminAccount.update({
            where: { id: admins.owner.id },
            data: { role: "owner" },
          });
        }
        const retried = await change(queued.id, "retry", action, 200, "owner");
        assert.deepEqual(
          [retried.status, retried.attempts, retried.retries],
          ["queued", 0, 1],
        );
        await change(queued.id, "retry", action, 200, "owner");
        assert.equal(await auditCount(queued.id, "retry"), 1);
        await cancel(queued.id);
      },
    );
    await t.test(
      "invalid PNGs, concurrent completion and lost-response replay never duplicate committed output",
      async () => {
        const queued = await create(),
          job = (await claim())!;
        assert.equal(job.id, queued.id);
        assert.equal(
          (await completeRaw(job, Buffer.from("not an image"))).status,
          400,
        );
        assert.equal(
          (
            await completeRaw(
              job,
              await sharp(image).resize(32, 32).png().toBuffer(),
            )
          ).status,
          400,
        );
        const original = storage.putPrivate.bind(storage),
          keys: string[] = [];
        storage.putPrivate = async (...args) => {
          if (args[0].startsWith("watermark-results/")) keys.push(args[0]);
          return original(...args);
        };
        try {
          const replies = await Promise.all([
            completeRaw(job),
            completeRaw(job),
          ]);
          assert.deepEqual(
            replies.map((r) => r.status),
            [200, 200],
          );
          assert.equal((await completeRaw(job)).status, 200);
        } finally {
          storage.putPrivate = original;
        }
        assert.equal(await auditCount(job.id, "complete"), 1);
        const row = await prisma.watermarkRenderJob.findUniqueOrThrow({
          where: { id: job.id },
        });
        assert.ok(keys.includes(row.resultKey!));
        assert.equal(new Set(keys).size, keys.length);
        for (const key of keys.filter((k) => k !== row.resultKey))
          await assert.rejects(
            storage.assertObject(key, row.resultBytes!, row.resultSha256!),
          );
        assert.deepEqual(await service.content(job.id, a.id), completedPng);
      },
    );
    await t.test(
      "a late finalizer cannot overwrite or delete the newer lease winner",
      async () => {
        const queued = await create(),
          stale = (await claim())!;
        assert.equal(stale.id, queued.id);
        const original = storage.putPrivate.bind(storage);
        let release!: () => void,
          entered!: () => void,
          first = true,
          staleKey = "";
        const hold = new Promise<void>((resolve) => {
            release = resolve;
          }),
          arrived = new Promise<void>((resolve) => {
            entered = resolve;
          });
        storage.putPrivate = async (...args) => {
          if (first && args[0].startsWith("watermark-results/")) {
            first = false;
            staleKey = args[0];
            entered();
            await hold;
          }
          return original(...args);
        };
        try {
          const late = completeRaw(stale);
          await arrived;
          await expire(stale.id);
          const winner = (await claim())!;
          assert.equal(winner.id, stale.id);
          assert.notEqual(winner.leaseToken, stale.leaseToken);
          assert.equal((await completeRaw(winner)).status, 200);
          release();
          assert.equal((await late).status, 409);
          assert.deepEqual(
            await service.content(winner.id, a.id),
            completedPng,
          );
          const row = await prisma.watermarkRenderJob.findUniqueOrThrow({
            where: { id: winner.id },
          });
          assert.notEqual(row.resultKey, staleKey);
          assert.equal(row.completedLease, winner.leaseToken);
          await assert.rejects(
            storage.assertObject(
              staleKey,
              completedPng.length,
              row.resultSha256!,
            ),
          );
          assert.equal(await auditCount(winner.id, "complete"), 1);
        } finally {
          release();
          storage.putPrivate = original;
        }
      },
    );
    await t.test(
      "audit failure rolls back enqueue, claim, failure, cancel and completion; retry after recovery succeeds",
      async () => {
        const queued = await create(),
          running = (await claim())!;
        assert.equal(running.id, queued.id);
        const second = await create(),
          input = body();
        await prisma.$executeRawUnsafe(
          "CREATE FUNCTION fail_render_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'watermark-render.%' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$",
        );
        await prisma.$executeRawUnsafe(
          'CREATE TRIGGER fail_render_audit BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_render_audit()',
        );
        try {
          await req(path, 500, write(input));
          assert.equal(
            await prisma.watermarkRenderJob.count({ where: { id: input.id } }),
            0,
          );
          await req(
            `${internal}/claim`,
            500,
            write({ workerId: randomUUID() }),
            "worker",
          );
          assert.equal((await get(second.id)).status, "queued");
          await req(
            `${internal}/${running.id}/fail`,
            500,
            leaseWrite(running.leaseToken, { code: "renderer_failed" }),
            "worker",
          );
          await change(
            running.id,
            "cancel",
            {
              requestId: randomUUID(),
              revision: (await get(running.id)).revision,
            },
            500,
          );
          assert.equal((await completeRaw(running)).status, 500);
          const persisted = await prisma.watermarkRenderJob.findUniqueOrThrow({
            where: { id: running.id },
          });
          assert.equal(persisted.status, "running");
          assert.equal(persisted.resultKey, null);
          assert.equal(await auditCount(running.id, "complete"), 0);
        } finally {
          await prisma.$executeRawUnsafe(
            'DROP TRIGGER fail_render_audit ON "AdminAuditLog"',
          );
          await prisma.$executeRawUnsafe("DROP FUNCTION fail_render_audit()");
        }
        assert.equal((await completeRaw(running)).status, 200);
        await cancel(second.id);
      },
    );
    await t.test(
      "failure backoff, bounded automatic/manual retries and cancelled completion",
      async () => {
        const queued = await create();
        for (let n = 0; n < 3; n++) {
          const job = (await claim())!;
          assert.equal(job.id, queued.id);
          await req(
            `${internal}/${job.id}/fail`,
            200,
            leaseWrite(job.leaseToken, { code: "storage_unavailable" }),
            "worker",
          );
          await req(
            `${internal}/${job.id}/fail`,
            409,
            leaseWrite(job.leaseToken, { code: "storage_unavailable" }),
            "worker",
          );
          assert.equal(await claim(), null);
          await prisma.watermarkRenderJob.update({
            where: { id: queued.id },
            data: { availableAt: new Date(0) },
          });
        }
        const failed = await get(queued.id);
        assert.equal(failed.status, "failed");
        assert.equal(failed.attempts, 3);
        await prisma.watermarkRenderJob.update({
          where: { id: queued.id },
          data: { retries: 5 },
        });
        await change(
          queued.id,
          "retry",
          { requestId: randomUUID(), revision: failed.revision },
          422,
        );
      },
    );
    await t.test(
      "concurrent enqueues respect the per-account active-job capacity",
      async () => {
        const replies = await Promise.all(
          Array.from({ length: 6 }, () => raw(path, write(body()))),
        );
        assert.deepEqual(
          replies.map((r) => r.status).sort(),
          [201, 201, 201, 201, 201, 422],
        );
        for (const response of replies) {
          const payload = (await response.json()) as { id: string };
          if (response.ok) await cancel(payload.id);
        }
        assert.equal(
          await prisma.watermarkRenderJob.count({
            where: { userId: a.id, status: { in: ["queued", "running"] } },
          }),
          0,
        );
      },
    );
    await t.test(
      "database relations reject forged source, base and auxiliary material ownership",
      async () => {
        const saved = await prisma.watermarkDraftRevision.findUniqueOrThrow({
          where: {
            draftId_revision: { draftId: source.id, revision: source.revision },
          },
        });
        const fields = {
          id: randomUUID(),
          userId: a.id,
          sourceRevisionId: saved.id,
          inputMaterialId: materialA,
          slotValues: {},
          requestHash: "synthetic",
          width: 96,
          height: 64,
        };
        for (const data of [
          { ...fields, userId: b.id, inputMaterialId: materialB },
          { ...fields, inputMaterialId: materialB },
        ])
          await assert.rejects(
            prisma.watermarkRenderJob.create({ data }),
            (e: any) => e.code === "P2003",
          );
        const row = await create();
        await assert.rejects(
          prisma.watermarkRenderInput.create({
            data: { jobId: row.id, userId: a.id, materialId: materialB },
          }),
          (e: any) => e.code === "P2003",
        );
        await cancel(row.id);
      },
    );
    await t.test(
      "deleted accounts cannot enqueue, download, renew or receive administrator retries",
      async () => {
        const queued = await create(),
          job = (await claim())!;
        assert.equal(job.id, queued.id);
        await prisma.user.update({
          where: { id: a.id },
          data: { deletedAt: new Date() },
        });
        await req(path, 401);
        await req(path, 401, write(body()));
        await req(`${path}/${queued.id}/content`, 401);
        await req(
          `${internal}/${job.id}/heartbeat`,
          409,
          leaseWrite(job.leaseToken),
          "worker",
        );
        assert.equal((await completeRaw(job)).status, 409);
        await change(
          job.id,
          "cancel",
          { requestId: randomUUID(), revision: 2 },
          409,
          "owner",
        );
        await expire(job.id);
        assert.equal(await claim(), null);
      },
    );
  },
);
