import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { configureHttp } from "../http";
import {
  createAdminFixture,
  ADMIN_TEST_PASSWORD,
} from "../testing/admin-fixture";
import { isolatedTestEnvironment } from "../testing/postgres";

async function main() {
  const env = isolatedTestEnvironment();
  env.ADMIN_ORIGINS = "http://127.0.0.1:3432";
  env.CORS_ORIGINS = "http://127.0.0.1:3432,http://127.0.0.1:3433";
  Object.assign(process.env, env);
  const migration = spawnSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
    {
      cwd: resolve(__dirname, "../.."),
      env,
      stdio: "inherit",
      timeout: 60000,
    },
  );
  if (migration.status !== 0) throw new Error("Website test migration failed");
  const prisma = new PrismaClient();
  const runId = process.env.LUMIO_WEBSITE_E2E_RUN_ID;
  if (!runId || !/^web-[a-z0-9-]+$/.test(runId))
    throw new Error("Missing dedicated website test run ID");
  const admins = await createAdminFixture(prisma, runId);
  const user = await prisma.user.create({
    data: {
      phone: "13990001111",
      nickname: runId,
      passwordHash: await bcrypt.hash(ADMIN_TEST_PASSWORD, 10),
    },
  });
  // Owned, clearly labelled display fixtures in the explicitly isolated DB.
  // A platform waiver is distinct from a paid order and is never a gateway mock.
  const now = new Date();
  await prisma.websitePublication.createMany({
    data: [
      {
        authorId: user.id,
        kind: "artist",
        displayName: "功能展示样例（非真实画师）",
        title: `E2E演示资料-${runId}`,
        summary: "公开联系人和演示标记的浏览器测试样例。",
        body: "这是专用测试库的演示正文，游客可以直接阅读全文。",
        city: "测试地区",
        contactText: "仅用于专用测试库功能展示。",
        publisherName: "平台功能测试联系人",
        publisherPhone: "010-55550123",
        contactConsentAt: now,
        isDemo: true,
        feeWaiverReason: "隔离浏览器展示样例平台豁免：不产生收费",
        coverStyle: "moon",
        status: "published",
        publishedAt: now,
        reviewedAt: now,
      },
      {
        authorId: user.id,
        kind: "merchant",
        displayName: "待付款测试资料（非真实商家）",
        title: `E2E待付款资料-${runId}`,
        summary: "此记录审核通过但未付款，不得向游客公开。",
        body: "专用测试库未付款样例，不对应真实商家。",
        city: "测试地区",
        contactText: "",
        publisherName: "待付款测试联系人",
        publisherPhone: "010-55550125",
        contactConsentAt: now,
        coverStyle: "tide",
        status: "approved",
        reviewedAt: now,
      },
    ],
  });
  const { AppModule } = await import("../app.module");
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  configureHttp(app);
  let closing = false;
  async function cleanup() {
    if (closing) return;
    closing = true;
    await app.close();
    await prisma.websitePublication.deleteMany({
      where: { authorId: user.id },
    });
    await prisma.user.delete({ where: { id: user.id } });
    await admins.cleanup();
    await prisma.$disconnect();
  }
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      void cleanup().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  try {
    await app.listen(3431, "127.0.0.1");
    console.log("Website E2E API ready (isolated database / mock SMS)");
  } catch (error) {
    await cleanup();
    throw error;
  }
}
void main().catch(() => {
  console.error(
    "Website test service failed; check isolated database and available ports",
  );
  process.exitCode = 1;
});
