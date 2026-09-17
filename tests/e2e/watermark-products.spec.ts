import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, type BrowserContext, type Locator } from "@playwright/test";
import { test } from "./fixtures";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reviewRecipe } from "../../services/api/src/testing/watermark-review-fixture";
import type {
  WatermarkProductView,
  WatermarkReviewSummary,
} from "@lumio/shared";

const sharp = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
)("sharp") as typeof import("../../services/api/node_modules/sharp");
const api = "http://127.0.0.1:3412/api";
const origin = "http://127.0.0.1:3412";
const adminHeaders = { origin };

async function authorFixture(context: BrowserContext) {
  const account = await createProfileFixture("商品版本测试作者");
  const name = `商品-${randomUUID().slice(0, 8)}`,
    draftId = randomUUID();
  try {
    const login = await context.request.post(`${api}/auth/login`, {
      data: { phone: account.user.phone, password: account.password },
    });
    expect(login.status(), await login.text()).toBe(201);
    const { accessToken } = await login.json();
    const headers = { authorization: `Bearer ${accessToken}` };
    async function material(color: { r: number; g: number; b: number }) {
      const id = randomUUID();
      const image = await sharp({
        create: {
          width: 48,
          height: 32,
          channels: 4,
          background: { ...color, alpha: 1 },
        },
      })
        .png()
        .toBuffer();
      const response = await context.request.put(
        `${api}/me/watermark/materials/${id}`,
        {
          headers,
          multipart: {
            file: {
              name: "synthetic-product.png",
              mimeType: "image/png",
              buffer: image,
            },
          },
        },
      );
      expect(response.status(), await response.text()).toBe(200);
      return id;
    }
    const materialId = await material({ r: 230, g: 40, b: 160 });
    let revision = 0;
    async function submit(approve = true, imageId = materialId) {
      const recipe = reviewRecipe(`wm-asset:${imageId}`);
      recipe.doc.layers.find((layer) => layer.id === "image")!.opacity = 1;
      const saved = await context.request.put(
        `${api}/me/watermark/drafts/${draftId}`,
        {
          headers,
          data: {
            requestId: randomUUID(),
            revision,
            title: `${name}草稿${revision + 1}`,
            status: "draft",
            recipe,
          },
        },
      );
      expect(saved.status(), await saved.text()).toBe(200);
      revision++;
      const response = await context.request.post(
        `${api}/me/watermark/reviews`,
        {
          headers,
          data: {
            id: randomUUID(),
            draftId,
            draftRevision: revision,
            description: `第${revision}版原创流程说明`,
          },
        },
      );
      expect(response.status(), await response.text()).toBe(201);
      let review = (await response.json()) as WatermarkReviewSummary;
      if (approve) {
        const approved = await context.request.put(
          `${api}/admin/watermark-reviews/${review.id}/decision`,
          {
            headers: adminHeaders,
            data: {
              requestId: randomUUID(),
              revision: review.revision,
              outcome: "approved",
              reason: "",
            },
          },
        );
        expect(approved.status(), await approved.text()).toBe(200);
        review = await approved.json();
      }
      return review;
    }
    async function create(review: WatermarkReviewSummary) {
      const response = await context.request.post(
        `${api}/admin/watermark-products`,
        {
          headers: adminHeaders,
          data: { id: randomUUID(), reviewId: review.id },
        },
      );
      expect(response.status(), await response.text()).toBe(201);
      return response.json() as Promise<WatermarkProductView>;
    }
    return {
      ...account,
      name,
      draftId,
      submit,
      create,
      material,
      deleteAuthor: () =>
        context.request.delete(`${api}/auth/account`, { headers }),
    };
  } catch (error) {
    await account.cleanup();
    throw error;
  }
}

async function previewHashes(container: Locator, color: number[]) {
  const previews = container.getByRole("img", { name: /^审核效果预览/ });
  await expect(previews).toHaveCount(4);
  const hashes = [];
  for (const preview of await previews.all()) {
    const src = await preview.getAttribute("src");
    const buffer = Buffer.from(src!.split(",")[1]!, "base64");
    const { data, info } = await sharp(buffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(Math.max(info.width, info.height)).toBe(640);
    const short = Math.min(info.width, info.height);
    const offset =
      (Math.round(info.height / 2 + short * 0.1) * info.width +
        Math.round(info.width / 2 + short * 0.15)) *
      info.channels;
    // Samples the uploaded opaque material, proving authenticated private pixels
    // reached each real renderer output rather than just four placeholder images.
    expect([...data.subarray(offset, offset + 3)]).toEqual(color);
    hashes.push(createHash("sha256").update(buffer).digest("hex"));
  }
  return hashes;
}

test("水印商品：审核入口创建、丢响应恢复、资料保存和归档恢复", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const author = await authorFixture(context);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const review = await author.submit(false);
    await page.goto("/review");
    await page
      .getByRole("row")
      .filter({ hasText: review.title })
      .getByRole("button", { name: "查看审核" })
      .click();
    let dialog = page.getByRole("dialog");
    const approve = dialog.getByRole("button", {
      name: "内容审核通过",
      exact: true,
    });
    await expect(approve).toBeEnabled();
    await approve.click();
    const createEndpoint = "**/api/admin/watermark-products";
    let createBody: unknown;
    await page.route(createEndpoint, async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      createBody = route.request().postDataJSON();
      const result = await route.fetch();
      expect(result.status()).toBe(201);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：创建响应丢失" }),
      });
    });
    await dialog.getByRole("button", { name: "筹备商品", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("创建响应丢失");
    await page.unroute(createEndpoint);
    const prepareRetry = dialog.getByRole("button", {
      name: "筹备商品",
      exact: true,
    });
    await expect(prepareRetry).toBeEnabled();
    await expect(prepareRetry).toHaveAttribute("aria-busy", "false");
    await prepareRetry.click();
    await expect(page).toHaveURL(/\/watermark-products\?id=/);
    const productId = new URL(page.url()).searchParams.get("id")!;
    expect(createBody).toEqual({ id: productId, reviewId: review.id });
    const rows = await context.request.get(
      `${api}/admin/watermark-products?draftId=${author.draftId}`,
    );
    expect((await rows.json()).total).toBe(1);
    dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("textbox", { name: "商品名称", exact: true }),
    ).toHaveValue(review.title);
    await previewHashes(dialog, [230, 40, 160]);
    await dialog
      .getByRole("textbox", { name: "商品名称", exact: true })
      .fill(`${author.name}商品展示名`);
    await dialog
      .getByRole("textbox", { name: "商品说明", exact: true })
      .fill("可用于横竖图的原创签名，筹备阶段尚未售卖。");
    const updateEndpoint = `**/api/admin/watermark-products/${productId}`;
    const attempts: unknown[] = [];
    await page.route(updateEndpoint, async (route) => {
      if (route.request().method() !== "PUT") {
        await route.continue();
        return;
      }
      attempts.push(route.request().postDataJSON());
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：保存响应丢失" }),
      });
    });
    await dialog
      .getByRole("button", { name: "保存商品资料", exact: true })
      .click();
    await expect(
      dialog.getByRole("alert").filter({ hasText: "保存响应丢失" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("textbox", { name: "商品名称", exact: true }),
    ).toBeDisabled();
    // The first write succeeded despite the missing response. Another admin
    // can edit meanwhile; retrying the older receipt must not show stale data.
    const subsequent = await context.request.put(
      `${api}/admin/watermark-products/${productId}`,
      {
        headers: adminHeaders,
        data: {
          requestId: randomUUID(),
          revision: 2,
          title: `${author.name}外部后续更新`,
          description: "其他管理员更新后的商品说明",
          status: "draft",
        },
      },
    );
    expect(subsequent.status(), await subsequent.text()).toBe(200);
    await page.unroute(updateEndpoint);
    await page.route(updateEndpoint, async (route) => {
      if (route.request().method() === "PUT")
        attempts.push(route.request().postDataJSON());
      await route.continue();
    });
    await dialog
      .getByRole("button", { name: "重试原操作", exact: true })
      .click();
    await expect(
      dialog.getByRole("button", { name: "保存商品资料", exact: true }),
    ).toBeEnabled();
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    let product = (await (
      await context.request.get(`${api}/admin/watermark-products/${productId}`)
    ).json()) as WatermarkProductView;
    expect(product.revision).toBe(3);
    expect(product.title).toBe(`${author.name}外部后续更新`);
    await expect(
      dialog.getByRole("textbox", { name: "商品名称", exact: true }),
    ).toHaveValue(product.title);
    expect(product.versions[0]!.title).toBe(review.title);
    await dialog.getByRole("button", { name: "归档商品", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "恢复筹备", exact: true }),
    ).toBeEnabled();
    await dialog.getByRole("button", { name: "恢复筹备", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "归档商品", exact: true }),
    ).toBeEnabled();
    product = await (
      await context.request.get(`${api}/admin/watermark-products/${productId}`)
    ).json();
    expect(product.status).toBe("draft");
    expect(product.revision).toBe(5);
    await page.screenshot({
      path: "test-results/admin-watermark-product.png",
      fullPage: true,
    });
    expect(errors).toEqual([]);
  } finally {
    await author.cleanup();
  }
});

test("水印商品：候选分页、追加重试与固定旧版真实效果不变", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const author = await authorFixture(context);
  try {
    const first = await author.submit();
    const product = await author.create(first);
    const blueId = await author.material({ r: 20, g: 90, b: 230 });
    for (let version = 2; version <= 7; version++)
      await author.submit(true, blueId);
    await page.goto(`/watermark-products?id=${product.id}`);
    const dialog = page.getByRole("dialog");
    const oldHashes = await previewHashes(dialog, [230, 40, 160]);
    const candidates = dialog.getByRole("region", { name: "可追加的审核版本" });
    await expect(
      candidates.getByRole("button", { name: "追加草稿第 7 版", exact: true }),
    ).toBeEnabled();
    await candidates.locator(".ant-pagination-item-2").click();
    const add = candidates.getByRole("button", {
      name: "追加草稿第 2 版",
      exact: true,
    });
    await expect(add).toBeEnabled();
    const endpoint = `**/api/admin/watermark-products/${product.id}/versions`;
    const attempts: unknown[] = [];
    await page.route(endpoint, async (route) => {
      attempts.push(route.request().postDataJSON());
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：版本响应丢失" }),
      });
    });
    await add.click();
    await expect(
      dialog.getByRole("alert").filter({ hasText: "版本响应丢失" }),
    ).toBeVisible();
    await page.unroute(endpoint);
    await page.route(endpoint, async (route) => {
      attempts.push(route.request().postDataJSON());
      await route.continue();
    });
    await dialog
      .getByRole("button", { name: "重试原操作", exact: true })
      .click();
    await expect(
      dialog.getByRole("button", { name: "保存商品资料", exact: true }),
    ).toBeEnabled();
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    const latest = (await (
      await context.request.get(`${api}/admin/watermark-products/${product.id}`)
    ).json()) as WatermarkProductView;
    expect(latest.versionCount).toBe(2);
    expect(
      latest.versions.map((version) => version.draftRevision).sort(),
    ).toEqual([1, 2]);
    await dialog
      .getByRole("button", { name: "查看商品版本 2", exact: true })
      .click();
    await expect(
      dialog.getByRole("region", { name: "商品固定版本预览" }),
    ).toContainText("草稿第 2 版");
    await previewHashes(dialog, [20, 90, 230]);
    await dialog
      .getByRole("button", { name: "查看商品版本 1", exact: true })
      .click();
    await expect(
      dialog.getByRole("region", { name: "商品固定版本预览" }),
    ).toContainText("草稿第 1 版");
    expect(await previewHashes(dialog, [230, 40, 160])).toEqual(oldHashes);
    await page.screenshot({
      path: "test-results/admin-watermark-product-history.png",
      fullPage: true,
    });
  } finally {
    await author.cleanup();
  }
});

test("水印商品：并发冲突刷新、只读账号查看历史与禁止修改", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const author = await authorFixture(context);
  try {
    const product = await author.create(await author.submit());
    await page.goto(`/watermark-products?id=${product.id}`);
    const dialog = page.getByRole("dialog");
    const title = dialog.getByRole("textbox", {
      name: "商品名称",
      exact: true,
    });
    await expect(title).toHaveValue(product.title);
    await title.fill("本页未保存的名称");
    const concurrent = await context.request.put(
      `${api}/admin/watermark-products/${product.id}`,
      {
        headers: adminHeaders,
        data: {
          requestId: randomUUID(),
          revision: product.revision,
          title: "其他管理员已保存的名称",
          description: product.description,
          status: product.status,
        },
      },
    );
    expect(concurrent.status(), await concurrent.text()).toBe(200);
    await dialog
      .getByRole("button", { name: "保存商品资料", exact: true })
      .click();
    await expect(
      dialog.getByRole("alert").filter({ hasText: "商品已发生变化" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "保存商品资料", exact: true }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "保存商品资料", exact: true }),
    ).toHaveAttribute("aria-busy", "false");
    await dialog
      .getByRole("button", { name: "重新读取最新商品", exact: true })
      .click();
    await expect(title).toHaveValue("其他管理员已保存的名称");
    await title.fill("重新读取后修改的名称");
    await dialog
      .getByRole("button", { name: "保存商品资料", exact: true })
      .click();
    await expect(
      dialog.getByRole("button", { name: "保存商品资料", exact: true }),
    ).toBeEnabled();
    const readOnly = await browser.newContext({ storageState: viewerState });
    try {
      const viewer = await readOnly.newPage();
      await viewer.goto(`${origin}/watermark-products?id=${product.id}`);
      const viewerDialog = viewer.getByRole("dialog");
      await expect(
        viewerDialog.getByRole("textbox", { name: "商品名称", exact: true }),
      ).toHaveValue("重新读取后修改的名称");
      await expect(
        viewerDialog.getByRole("textbox", { name: "商品名称", exact: true }),
      ).toBeDisabled();
      await expect(
        viewerDialog.getByRole("button", { name: "保存商品资料", exact: true }),
      ).toBeDisabled();
      await expect(
        viewerDialog.getByRole("button", { name: "归档商品", exact: true }),
      ).toBeDisabled();
      await previewHashes(viewerDialog, [230, 40, 160]);
      const next = await author.submit();
      await viewerDialog
        .getByRole("button", { name: "刷新可用版本", exact: true })
        .click();
      await expect(
        viewerDialog.getByRole("button", {
          name: "追加草稿第 2 版",
          exact: true,
        }),
      ).toBeDisabled();
      const denied = await readOnly.request.post(
        `${api}/admin/watermark-products/${product.id}/versions`,
        {
          headers: adminHeaders,
          data: { requestId: randomUUID(), revision: 3, reviewId: next.id },
        },
      );
      expect(denied.status(), await denied.text()).toBe(403);
    } finally {
      await readOnly.close();
    }
  } finally {
    await author.cleanup();
  }
});

test("水印商品：作者注销后仍可按原资料归档，不能恢复筹备", async ({
  page,
  context,
}) => {
  const author = await authorFixture(context);
  try {
    const product = await author.create(await author.submit());
    const deleted = await author.deleteAuthor();
    expect(deleted.status(), await deleted.text()).toBe(200);
    await page.goto(`/watermark-products?id=${product.id}`);
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("textbox", { name: "商品名称", exact: true }),
    ).toHaveValue(product.title);
    await expect(
      dialog.getByRole("textbox", { name: "商品名称", exact: true }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "保存商品资料", exact: true }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "归档商品", exact: true }),
    ).toBeEnabled();
    await dialog.getByRole("button", { name: "归档商品", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "恢复筹备", exact: true }),
    ).toBeDisabled();
    const archived = (await (
      await context.request.get(`${api}/admin/watermark-products/${product.id}`)
    ).json()) as WatermarkProductView;
    expect(archived.status).toBe("archived");
    expect(archived.title).toBe(product.title);
    expect(archived.description).toBe(product.description);
  } finally {
    await author.cleanup();
  }
});
