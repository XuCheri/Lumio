import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { artworkImageFixture } from "../../services/api/src/testing/artwork-image-fixture";

test.use({ actionTimeout: 15_000 });

test("私有母版：真实图片上传、丢失响应重试、换版与只读预览", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const title = `母版旅程-${randomUUID().slice(0, 8)}`;
  const id = randomUUID();
  const path = `/api/admin/artworks/${id}/media`;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1100 });
  const created = await context.request.post("/api/admin/artworks", {
    headers: { origin: "http://127.0.0.1:3412" },
    data: { id, title, category: "illustration", adminNotes: "" },
  });
  expect(created.status()).toBe(201);
  await page.goto("/artworks");
  const row = page.getByRole("row").filter({ hasText: title });
  await row.getByRole("button", { name: "管理母版" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("尚未上传母版");
  const buffer = await artworkImageFixture();
  expect(buffer.length).toBeGreaterThan(3 * 1024 * 1024);
  const file = { name: "真实母版.png", mimeType: "image/png", buffer };
  await dialog.getByLabel("选择母版图片").setInputFiles(file);
  const receipts: string[] = [];
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    receipts.push((await response.json()).id);
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：上传成功响应丢失" }),
    });
  });
  await dialog.getByRole("button", { name: "上传母版", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("上传成功响应丢失");
  await page.unroute(`**${path}`);
  const replay = page.waitForResponse(
    (response) =>
      response.url().endsWith(path) && response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "上传母版", exact: true }).click();
  expect((await (await replay).json()).id).toBe(receipts[0]);
  await expect(dialog).toContainText("母版版本：1");
  await expect(dialog.getByRole("alert")).toContainText("母版上传完成");
  const image = dialog.getByRole("img", { name: "母版私有预览" });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(640);
  const first = await (await context.request.get(path)).json();
  expect(first.uploads).toHaveLength(1);
  expect(first.current.bytes).toBe(buffer.length);
  expect(first.current.fileName).toBe(file.name);
  const response = await context.request.get(first.current.previewUrl);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  await dialog.getByLabel("选择母版图片").setInputFiles({
    name: "伪造.png",
    mimeType: "image/png",
    buffer: Buffer.from("not an image"),
  });
  await dialog.getByRole("button", { name: "上传母版", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("静态 PNG");
  expect((await (await context.request.get(path)).json()).revision).toBe(1);
  await dialog.getByLabel("选择母版图片").setInputFiles({
    name: "新版.png",
    mimeType: "image/png",
    buffer: await artworkImageFixture(80),
  });
  await dialog.getByRole("button", { name: "上传母版", exact: true }).click();
  await expect(dialog).toContainText("母版版本：2");
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(80);
  await dialog
    .getByRole("row")
    .filter({ hasText: "真实母版.png" })
    .getByRole("button", { name: "查看预览" })
    .click();
  await expect(dialog).toContainText("历史母版 · 真实母版.png");
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(640);
  await dialog.getByRole("button", { name: /^关\s*闭$/ }).click();
  await page.reload();
  await row.getByRole("button", { name: "管理母版" }).click();
  await expect(dialog).toContainText("当前母版 · 新版.png");
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(80);
  await expect(dialog).toHaveCSS("opacity", "1");
  await page.screenshot({
    path: "test-results/admin-artwork-media.png",
    fullPage: true,
    animations: "disabled",
  });
  const readOnly = await browser.newContext({ storageState: viewerState });
  try {
    const view = await readOnly.newPage();
    await view.goto("http://127.0.0.1:3412/artworks");
    await view
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: "查看母版" })
      .click();
    const readDialog = view.getByRole("dialog");
    await expect(readDialog).toContainText("当前母版 · 新版.png");
    await expect(readDialog.getByLabel("选择母版图片")).toHaveCount(0);
    await expect(
      readDialog.getByRole("button", { name: "上传母版" }),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        readDialog
          .getByRole("img", { name: "母版私有预览" })
          .evaluate((el: HTMLImageElement) => el.naturalWidth),
      )
      .toBe(80);
  } finally {
    await readOnly.close();
  }
  expect(errors).toEqual([]);
});
