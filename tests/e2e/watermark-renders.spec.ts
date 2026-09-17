import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reviewRecipe } from "../../services/api/src/testing/watermark-review-fixture";
import { requireTestDatabaseUrl } from "../../services/api/src/testing/postgres";
import { createOwnWatermarkProductFixture } from "../../services/api/src/testing/own-watermark-product-fixture";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const sharp = requireApi(
  "sharp",
) as typeof import("../../services/api/node_modules/sharp");
const { PrismaClient } = requireApi(
  "@prisma/client",
) as typeof import("../../services/api/node_modules/@prisma/client");

test("出图管理：取消排队任务、恢复失败任务、响应丢失后重试及只读权限", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const account = await createProfileFixture("云端出图测试作者");
  const prisma = new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
  const api = "http://127.0.0.1:3412/api",
    title = `云端出图-${randomUUID().slice(0, 8)}`;
  const errors: string[] = [];
  let productFixture: Awaited<
    ReturnType<typeof createOwnWatermarkProductFixture>
  > | null = null;
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    const login = await context.request.post(`${api}/auth/login`, {
      data: { phone: account.user.phone, password: account.password },
    });
    expect(login.status()).toBe(201);
    const headers = {
      authorization: `Bearer ${(await login.json()).accessToken}`,
    };
    const materialId = randomUUID(),
      draftId = randomUUID();
    const image = await sharp({
      create: { width: 96, height: 64, channels: 4, background: "#224466" },
    })
      .png()
      .toBuffer();
    const upload = await context.request.put(
      `${api}/me/watermark/materials/${materialId}`,
      {
        headers,
        multipart: {
          file: { name: "synthetic.png", mimeType: "image/png", buffer: image },
        },
      },
    );
    expect(upload.status(), await upload.text()).toBe(200);
    const saved = await context.request.put(
      `${api}/me/watermark/drafts/${draftId}`,
      {
        headers,
        data: {
          requestId: randomUUID(),
          revision: 0,
          title,
          status: "draft",
          recipe: reviewRecipe(),
        },
      },
    );
    expect(saved.status(), await saved.text()).toBe(200);
    const source = await prisma.watermarkDraftRevision.findUniqueOrThrow({
      where: { draftId_revision: { draftId, revision: 1 } },
    });
    // Synthetic queued/failed states make operator actions deterministic. The API integration
    // suite separately proves real enqueue, failure, lease expiry and retry transitions.
    const queuedId = randomUUID(),
      failedId = randomUUID();
    for (const id of [queuedId, failedId]) {
      await prisma.watermarkRenderJob.create({
        data: {
          id,
          userId: account.user.id,
          sourceRevisionId: source.id,
          inputMaterialId: materialId,
          slotValues: { base: `wm-asset:${materialId}` },
          requestHash: "synthetic operator fixture",
          width: 96,
          height: 64,
          status: id === failedId ? "failed" : "queued",
          attempts: id === failedId ? 3 : 0,
          errorCode: id === failedId ? "renderer_failed" : "",
          availableAt: new Date(Date.now() + 86400000),
          completedAt: id === failedId ? new Date() : null,
        },
      });
      await prisma.watermarkRenderInput.create({
        data: { jobId: id, userId: account.user.id, materialId },
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/renders");
    await expect(
      page.getByRole("heading", { name: "水印出图任务" }),
    ).toBeVisible();
    const rows = page.getByRole("row").filter({ hasText: title });
    await expect(rows).toHaveCount(2);
    const queued = rows.filter({ hasText: "排队中" });
    await queued.getByRole("button", { name: "取消出图", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "确认取消" })
      .click();
    await expect(rows.filter({ hasText: "已取消" })).toHaveCount(1);
    expect(
      (
        await prisma.watermarkRenderJob.findUniqueOrThrow({
          where: { id: queuedId },
        })
      ).status,
    ).toBe("cancelled");
    const endpoint = `**/api/admin/watermark-renders/${failedId}/retry`;
    await page.route(endpoint, async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：重试响应丢失" }),
      });
    });
    await rows.getByRole("button", { name: "重试出图", exact: true }).click();
    await expect(
      page.getByRole("alert", { name: "出图任务错误" }),
    ).toContainText("重试响应丢失");
    await page.unroute(endpoint);
    await rows.getByRole("button", { name: "重试出图", exact: true }).click();
    await expect
      .poll(
        async () =>
          (
            await prisma.watermarkRenderJob.findUniqueOrThrow({
              where: { id: failedId },
            })
          ).status,
        { timeout: 20000 },
      )
      .toBe("succeeded");
    await page.getByRole("button", { name: "刷新出图任务" }).click();
    await expect(rows.filter({ hasText: "已完成" })).toHaveCount(1);
    expect(
      await prisma.adminAuditLog.count({
        where: { targetId: failedId, action: "watermark-render.retry" },
      }),
    ).toBe(1);
    const metadata = await context.request.get(
      `${api}/admin/watermark-renders`,
    );
    const serialized = JSON.stringify(await metadata.json());
    for (const key of [
      "objectKey",
      "resultKey",
      "slotValues",
      "leaseToken",
      "inputMaterialId",
    ])
      expect(serialized).not.toContain(`"${key}"`);
    await expect(rows.locator("img")).toHaveCount(0);
    const content = await page.locator(".admin-content").boundingBox();
    const heading = await page
      .getByRole("heading", { name: "水印出图任务" })
      .boundingBox();
    const firstCell = await rows
      .first()
      .getByRole("cell")
      .first()
      .boundingBox();
    if (heading!.x < content!.x || heading!.y < content!.y) {
      console.log(
        "Render layout diagnostics",
        await page.locator(".admin-content").evaluate((el) => ({
          scrollLeft: el.scrollLeft,
          scrollTop: el.scrollTop,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          overflow: getComputedStyle(el).overflow,
          innerWidth: el
            .querySelector(".admin-content-inner")
            ?.getBoundingClientRect().width,
        })),
      );
    }
    expect(heading!.x).toBeGreaterThanOrEqual(content!.x);
    expect(heading!.y).toBeGreaterThanOrEqual(content!.y);
    expect(firstCell!.x).toBeGreaterThanOrEqual(content!.x);
    await page.screenshot({
      path: "test-results/admin-watermark-renders.png",
      fullPage: true,
    });
    productFixture = await createOwnWatermarkProductFixture(
      prisma,
      account.user.id,
    );
    const productRender = await context.request.post(
      `${api}/me/watermark/products/${productFixture.productId}/versions/${productFixture.versionId}/renders`,
      {
        headers,
        data: {
          id: randomUUID(),
          inputMaterialId: materialId,
          slotValues: {
            [productFixture.slots.text]: "作者后台来源验证",
            [productFixture.slots.logo]: `wm-asset:${materialId}`,
          },
        },
      },
    );
    expect(productRender.status(), await productRender.text()).toBe(201);
    const productJob = await productRender.json();
    await expect
      .poll(
        async () =>
          (
            await prisma.watermarkRenderJob.findUniqueOrThrow({
              where: { id: productJob.id },
            })
          ).status,
        { timeout: 30000 },
      )
      .toBe("succeeded");
    await page.getByRole("button", { name: "刷新出图任务" }).click();
    const productRow = page
      .getByRole("row")
      .filter({ hasText: productFixture.versionTitle });
    await expect(productRow).toHaveCount(1);
    const sourceLabel = `商品固定版本：${productFixture.versionTitle} · 第 1 版（作者试运行）`;
    await expect(productRow).toContainText(sourceLabel);
    await expect(productRow.locator("img")).toHaveCount(0);
    await productRow
      .getByRole("button", {
        name: `查看出图任务：${productFixture.versionTitle}`,
        exact: true,
      })
      .click();
    const detail = page.getByRole("dialog");
    await expect(detail).toContainText(sourceLabel);
    await expect(detail.locator("img")).toHaveCount(0);
    await page.screenshot({
      path: "test-results/admin-product-trial-source.png",
      fullPage: true,
    });
    await detail.getByRole("button", { name: "关闭详情", exact: true }).click();
    const readonly = await browser.newContext({ storageState: viewerState });
    try {
      const viewer = await readonly.newPage();
      await viewer.goto("http://127.0.0.1:3412/renders");
      await expect(
        viewer.getByRole("alert", { name: "出图任务错误" }),
      ).toBeVisible();
      await expect(
        viewer.getByRole("row").filter({ hasText: title }),
      ).toHaveCount(0);
      expect(
        (await readonly.request.get(`${api}/admin/watermark-renders`)).status(),
      ).toBe(403);
      expect(
        (
          await readonly.request.post(
            `${api}/admin/watermark-renders/${failedId}/retry`,
            {
              headers: { origin: "http://127.0.0.1:3412" },
              data: { requestId: randomUUID(), revision: 1 },
            },
          )
        ).status(),
      ).toBe(403);
    } finally {
      await readonly.close();
    }
    expect(errors).toEqual([]);
  } finally {
    await productFixture?.cleanup();
    await account.cleanup();
    await prisma.$disconnect();
  }
});
