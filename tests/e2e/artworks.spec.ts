import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
test.use({ actionTimeout: 15000 });

test("作品建档：保存响应丢失重试、编辑冲突、署名入口、归档恢复与只读查看", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const title = `建档旅程-${randomUUID().slice(0, 8)}`;
  const notes = "内部制作备注：待补母版";
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/artworks");
  await expect(
    page.getByRole("heading", { name: "作品建档", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "新建作品", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "保存作品", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("作品名称");
  await dialog.getByLabel("作品名称", { exact: true }).fill(title);
  await dialog.getByLabel("内部备注", { exact: true }).fill(notes);
  await page.route("**/api/admin/artworks", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：创建响应丢失，请重试" }),
    });
  });
  await dialog.getByRole("button", { name: "保存作品", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("创建响应丢失");
  await expect(dialog.getByLabel("作品名称", { exact: true })).toHaveValue(
    title,
  );
  await page.unroute("**/api/admin/artworks");
  await dialog.getByRole("button", { name: "保存作品", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("草稿");
  await page.reload();
  await expect(row).toContainText("待补录");
  const list = await context.request.get(
    `/api/admin/artworks?q=${encodeURIComponent(title)}`,
  );
  const product = (await list.json()).items[0];
  expect(product.revision).toBe(1);
  expect(product.adminNotes).toBe(notes);
  const headers = { origin: "http://127.0.0.1:3412" };
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  const update = {
    title,
    category: "illustration",
    adminNotes: notes + "（其他运营已更新）",
    status: "draft",
    revision: 1,
  };
  expect(
    (
      await context.request.put(`/api/admin/artworks/${product.id}`, {
        headers,
        data: update,
      })
    ).status(),
  ).toBe(200);
  await dialog.getByLabel("内部备注", { exact: true }).fill("当前页面的旧草稿");
  await dialog.getByRole("button", { name: "保存作品", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("其他操作修改");
  await expect(dialog.getByLabel("内部备注", { exact: true })).toHaveValue(
    "当前页面的旧草稿",
  );
  await dialog.getByRole("button", { name: "重新载入" }).click();
  await expect(dialog.getByLabel("内部备注", { exact: true })).toHaveValue(
    update.adminNotes,
  );
  await dialog.getByLabel("作品状态", { exact: true }).press("ArrowDown");
  await page.getByTitle("已归档", { exact: true }).last().click();
  await dialog.getByRole("button", { name: "保存作品", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("已归档");
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  await dialog.getByLabel("作品状态", { exact: true }).press("ArrowDown");
  await page.getByTitle("草稿", { exact: true }).last().click();
  await dialog.getByRole("button", { name: "保存作品", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("草稿");

  const artist = {
    id: randomUUID(),
    displayName: `${title}-画师`,
    bio: "",
    status: "active",
  };
  expect(
    (
      await context.request.post("/api/admin/artists", {
        headers,
        data: artist,
      })
    ).status(),
  ).toBe(201);
  await row.getByRole("button", { name: "维护署名" }).click();
  await expect(page).toHaveURL(new RegExp(`/products\\?id=${product.id}`));
  await expect(dialog).toContainText(title);
  await dialog.getByRole("combobox", { name: "画师署名" }).click();
  await dialog
    .getByRole("combobox", { name: "画师署名" })
    .fill(artist.displayName);
  await page
    .getByTitle(`${artist.displayName} (${artist.id.slice(0, 8)})`, {
      exact: true,
    })
    .last()
    .click();
  await dialog.getByText(title, { exact: true }).click();
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/artworks");
  await expect(row).toContainText(artist.displayName);
  await page.getByLabel("搜索建档作品").fill(title);
  await page.getByLabel("搜索建档作品").press("Enter");
  await expect(row).toHaveCount(1);
  await expect(
    page.getByRole("row").filter({ hasText: "Integration item 0" }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/admin-artworks.png",
    fullPage: true,
  });
  const home = await context.request.get("/api/catalog/home");
  expect(await home.text()).not.toContain(title);
  const readOnly = await browser.newContext({ storageState: viewerState });
  try {
    const view = await readOnly.newPage();
    await view.goto("http://127.0.0.1:3412/artworks");
    await expect(view.getByRole("button", { name: "新建作品" })).toBeDisabled();
    await view
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: /^查\s*看$/ })
      .click();
    await expect(
      view.getByRole("dialog").getByLabel("作品名称", { exact: true }),
    ).toBeDisabled();
    await expect(
      view.getByRole("dialog").getByRole("button", { name: "保存作品" }),
    ).toHaveCount(0);
    await view.goto(`http://127.0.0.1:3412/products?id=${product.id}`);
    await expect(
      view
        .getByRole("dialog")
        .getByRole("button", { name: "保存", exact: true }),
    ).toBeDisabled();
    await expect(
      view.getByRole("dialog").getByRole("combobox", { name: "画师署名" }),
    ).toBeDisabled();
  } finally {
    await readOnly.close();
  }
  expect(errors).toEqual([]);
});
