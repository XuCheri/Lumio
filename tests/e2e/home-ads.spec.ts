import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
test.use({ actionTimeout: 15000 });
test("首页广告：草稿重试、内容选择、发布、冲突恢复、下架和 viewer 只读", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const title = `广告旅程-${randomUUID().slice(0, 8)}`;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/ops");
  await expect(
    page.getByRole("heading", { name: "首页广告", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "新建广告", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("广告标题");
  await dialog.getByLabel("广告标题", { exact: true }).fill(title);
  await dialog.getByLabel("广告副标题", { exact: true }).fill("测试运营文案");
  await dialog
    .getByRole("combobox", { name: "跳转类型", exact: true })
    .press("Enter");
  await page.getByTitle("指定奖池", { exact: true }).last().click();
  await dialog.getByRole("combobox", { name: "跳转内容", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "跳转内容", exact: true })
    .fill("Integration pool");
  await page
    .getByTitle(/Integration pool/)
    .last()
    .click();
  await dialog
    .getByRole("button", { name: "使用目标封面", exact: true })
    .click();
  await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
    /https:\/\/example.test\/pool.jpg/,
  );
  await page.route("**/api/admin/home-ads", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：保存响应丢失，请重试" }),
    });
  });
  await dialog.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("响应丢失");
  await expect(dialog.getByLabel("广告标题", { exact: true })).toHaveValue(
    title,
  );
  await page.unroute("**/api/admin/home-ads");
  await dialog.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("草稿");
  const headers = { origin: "http://127.0.0.1:3412" };
  const list = await context.request.get(
    `/api/admin/home-ads?q=${encodeURIComponent(title)}`,
  );
  const ad = (await list.json()).items[0];
  expect(ad.revision).toBe(1);
  expect(
    (
      await (
        await context.request.get("http://127.0.0.1:3411/api/catalog/home-ads")
      ).json()
    ).items.some((a: { id: string }) => a.id === ad.id),
  ).toBe(false);
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  await dialog
    .getByRole("combobox", { name: "广告状态", exact: true })
    .press("Enter");
  await page.getByTitle("已上架", { exact: true }).last().click();
  await dialog
    .getByLabel("开始时间（北京）", { exact: true })
    .fill("2026-01-01T08:00");
  await dialog.getByRole("button", { name: "保存广告", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("展示中");
  const published = await (
    await context.request.get(`/api/admin/home-ads/${ad.id}`)
  ).json();
  expect(published.startsAt).toBe("2026-01-01T00:00:00.000Z");
  expect(
    (
      await (
        await context.request.get("http://127.0.0.1:3411/api/catalog/home-ads")
      ).json()
    ).items.some((a: { id: string }) => a.id === ad.id),
  ).toBe(true);
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  const update = {
    title: published.title,
    subtitle: "另一位运营已更新",
    imageUrl: published.imageUrl,
    placement: published.placement,
    sortOrder: published.sortOrder,
    targetKind: published.targetKind,
    targetId: published.targetId,
    startsAt: published.startsAt,
    endsAt: published.endsAt,
    status: published.status,
    revision: published.revision,
  };
  expect(
    (
      await context.request.put(`/api/admin/home-ads/${ad.id}`, {
        headers,
        data: update,
      })
    ).status(),
  ).toBe(200);
  await dialog.getByLabel("广告副标题", { exact: true }).fill("保留当前草稿");
  await dialog.getByRole("button", { name: "保存广告", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("其他操作修改");
  await expect(dialog.getByLabel("广告副标题", { exact: true })).toHaveValue(
    "保留当前草稿",
  );
  await dialog.getByRole("button", { name: "重新载入", exact: true }).click();
  await expect(dialog.getByLabel("广告副标题", { exact: true })).toHaveValue(
    "另一位运营已更新",
  );
  await dialog
    .getByRole("combobox", { name: "广告状态", exact: true })
    .press("Enter");
  await page.getByTitle("已下架", { exact: true }).last().click();
  await dialog.getByRole("button", { name: "保存广告", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("已下架");
  await page.reload();
  await expect(row).toContainText("已下架");
  expect(
    (
      await (
        await context.request.get("http://127.0.0.1:3411/api/catalog/home-ads")
      ).json()
    ).items.some((a: { id: string }) => a.id === ad.id),
  ).toBe(false);
  const readonly = await browser.newContext({ storageState: viewerState });
  try {
    const read = await readonly.newPage();
    await read.goto("http://127.0.0.1:3412/ops");
    await expect(
      read.getByRole("heading", { name: "首页广告", exact: true }),
    ).toBeVisible();
    await expect(
      read.getByRole("button", { name: "新建广告", exact: true }),
    ).toHaveCount(0);
    await read
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: /^查\s*看$/ })
      .click();
    await expect(
      read.getByRole("dialog").getByLabel("广告标题", { exact: true }),
    ).toBeDisabled();
    await expect(
      read
        .getByRole("dialog")
        .getByRole("button", { name: "保存广告", exact: true }),
    ).toHaveCount(0);
    expect(
      (
        await readonly.request.put(
          `http://127.0.0.1:3412/api/admin/home-ads/${ad.id}`,
          { headers, data: update },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await readonly.close();
  }
  await page.getByLabel("搜索首页广告", { exact: true }).fill(title);
  await page.getByLabel("搜索首页广告", { exact: true }).press("Enter");
  await expect(row).toHaveCount(1);
  await page.locator(".ant-spin-spinning").waitFor({ state: "hidden" });
  await page.screenshot({
    path: "test-results/home-ads-admin.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  await expect(dialog.getByLabel("广告标题", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "保存广告", exact: true }),
  ).toBeInViewport();
  await expect(
    dialog.getByRole("button", { name: "使用目标封面", exact: true }),
  ).toBeEnabled();
  await page.screenshot({
    path: "test-results/home-ads-admin-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await dialog.screenshot({
    path: "test-results/home-ads-editor.png",
    animations: "disabled",
  });
  expect(errors).toEqual([]);
});
