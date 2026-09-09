import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { configureHttp } from "../http";
import { createAdminFixture } from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { isolatedTestEnvironment } from "../testing/postgres";
import { createCustomerFixture } from "../testing/customer-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import {
  startTestRenderWorker,
  TEST_RENDER_WORKER_KEY,
} from "../testing/render-worker-fixture";

let stage = "configuration";
async function main() {
  const env = isolatedTestEnvironment();
  const runId = process.env.LUMIO_E2E_RUN_ID;
  if (!runId || !/^[a-z0-9-]{1,40}$/.test(runId))
    throw new Error("缺少合法的 LUMIO_E2E_RUN_ID");
  const drawAt = new Date(process.env.LUMIO_E2E_DRAW_AT ?? Date.now());
  if (!Number.isFinite(drawAt.getTime()))
    throw new Error("缺少合法的测试抽取时间");
  env.ADMIN_ORIGINS = "http://127.0.0.1:3412";
  env.CORS_ORIGINS = env.ADMIN_ORIGINS;
  env.WATERMARK_WORKER_TOKEN = TEST_RENDER_WORKER_KEY;
  Object.assign(process.env, env);
  stage = "migration";
  const migration = spawnSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
    {
      cwd: resolve(__dirname, "../.."),
      env,
      stdio: "inherit",
      timeout: 60_000,
    },
  );
  if (migration.error || migration.status !== 0)
    throw new Error("功能测试迁移失败");
  const prisma = new PrismaClient();
  let storage: Awaited<ReturnType<typeof createObjectStoreFixture>> | undefined;
  let app: INestApplication | undefined;
  let admins: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
  let fixture: Awaited<ReturnType<typeof createGachaFixture>> | undefined;
  let customer: Awaited<ReturnType<typeof createCustomerFixture>> | undefined;
  let closing: Promise<void> | undefined;
  let worker: Awaited<ReturnType<typeof startTestRenderWorker>> | undefined;
  const cleanup = () =>
    (closing ??= (async () => {
      try {
        await worker?.cleanup();
        await app?.close();
        await customer?.cleanup();
        await fixture?.cleanup();
        await admins?.cleanup();
      } finally {
        await prisma.$disconnect();
        await storage?.cleanup();
      }
    })());
  try {
    stage = "object-storage";
    storage = await createObjectStoreFixture();
    Object.assign(process.env, storage.env);
    stage = "admin-fixture";
    admins = await createAdminFixture(prisma, runId);
    stage = "gacha-fixture";
    fixture = await createGachaFixture(prisma);
    stage = "fixture-draw";
    await fixture.service.draw(fixture.userId, {
      poolId: fixture.poolId,
      poolVersionId: fixture.versionId,
      mode: "single",
      idempotencyKey: `e2e-${runId}`,
    });
    // 与浏览器共享明确的夹具时间，构建跨过上海午夜也不会误判今日统计。
    await prisma.gachaDraw.updateMany({
      where: { userId: fixture.userId },
      data: { createdAt: drawAt },
    });
    stage = "customer-fixture";
    customer = await createCustomerFixture(prisma, fixture.userId, runId);
    stage = "application";
    const { AppModule } = await import("../app.module");
    app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    configureHttp(app);
    // Playwright 终止自己的进程组时，先清理本次夹具，再正常退出。
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.once(signal, () => {
        void cleanup().then(
          () => process.exit(0),
          () => process.exit(1),
        );
      });
    stage = "listen";
    await app.listen(3411, "127.0.0.1");
    stage = "render-worker";
    worker = await startTestRenderWorker("http://127.0.0.1:3411");
    stage = "ready";
    console.log("Admin E2E API ready");
  } catch (error) {
    await cleanup();
    throw error;
  }
}
void main().catch((error) => {
  console.error("后台功能测试服务启动失败，请检查专用测试库、构建和端口");
  // Do not print raw errors: Prisma/config errors may contain URLs or credentials.
  console.error(
    JSON.stringify({
      stage,
      errorType: error instanceof Error ? error.name : "unknown",
      code:
        typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
          ? error.code
          : undefined,
    }),
  );
  process.exitCode = 1;
});
