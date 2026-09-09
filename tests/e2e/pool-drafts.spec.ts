import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
test.use({ actionTimeout: 15000 });

test("奖池筹备：真实保存、响应丢失重试、缺项检查、冲突恢复、归档与只读权限", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const title = `筹备旅程-${randomUUID().slice(0, 8)}`;
  const merchantId = randomUUID(),
    productId = randomUUID();
  const headers = { origin: "http://127.0.0.1:3412" };
  expect(
    (
      await context.request.post("/api/admin/merchants", {
        headers,
        data: {
          id: merchantId,
          displayName: title + "商家",
          kind: "self_operated",
          bio: "",
          status: "active",
        },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await context.request.post("/api/admin/artworks", {
        headers,
        data: {
          id: productId,
          title: title + "作品",
          category: "illustration",
          adminNotes: "",
        },
      })
    ).status(),
  ).toBe(201);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/pool-drafts");
  await expect(
    page.getByRole("heading", { name: "奖池筹备", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "新建奖池草稿", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).not.toHaveClass(/ant-zoom-(?:appear|enter)/);
  await expect(dialog).toHaveCSS("transform", "none");
  await dialog.getByLabel("奖池草稿名称", { exact: true }).fill(title);
  await dialog
    .getByRole("combobox", { name: "选择草稿商家", exact: true })
    .click();
  await dialog
    .getByRole("combobox", { name: "选择草稿商家", exact: true })
    .fill(title);
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText(title + "商家", { exact: true })
    .click();
  await dialog
    .getByRole("spinbutton", { name: "奖池单抽价格", exact: true })
    .fill("12");
  await dialog
    .getByRole("combobox", { name: "选择加入的作品", exact: true })
    .click();
  await dialog
    .getByRole("combobox", { name: "选择加入的作品", exact: true })
    .fill(title);
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText(title + "作品", { exact: true })
    .click();
  await dialog
    .getByRole("spinbutton", { name: "第1件库存", exact: true })
    .fill("30");
  await dialog
    .getByRole("spinbutton", { name: "第1件权重", exact: true })
    .fill("10000");
  await dialog
    .getByRole("combobox", { name: "奖池题材标签", exact: true })
    .fill("古风");
  await dialog
    .getByRole("combobox", { name: "奖池题材标签", exact: true })
    .press("Enter");
  await dialog.getByLabel("奖池内部备注", { exact: true }).fill("本期筹备备注");
  await page.route("**/api/admin/pool-drafts", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：保存响应丢失" }),
    });
  });
  await dialog
    .getByRole("button", { name: "保存草稿并检查", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("保存响应丢失");
  await expect(dialog.getByLabel("奖池草稿名称", { exact: true })).toHaveValue(
    title,
  );
  await page.unroute("**/api/admin/pool-drafts");
  await dialog
    .getByRole("button", { name: "保存草稿并检查", exact: true })
    .click();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "的准备检查" }),
  ).toContainText("已保存修订 1");
  await expect(
    dialog.getByRole("alert").filter({ hasText: "的准备检查" }),
  ).toContainText("母版及预览上传");
  await expect(
    dialog.getByRole("alert").filter({ hasText: "的准备检查" }),
  ).toContainText("画师署名");
  const listed = await (
    await context.request.get(
      `/api/admin/pool-drafts?q=${encodeURIComponent(title)}`,
    )
  ).json();
  expect(listed.total).toBe(1);
  const id = listed.items[0].id;
  const draft = await (
    await context.request.get(`/api/admin/pool-drafts/${id}`)
  ).json();
  expect(draft.config.items).toEqual([
    { productId, rarity: "normal", stock: 30, weightBps: 10000 },
  ]);
  expect(draft.config.themes).toEqual(["古风"]);
  expect(draft.config.merchantId).toBe(merchantId);
  expect((await context.request.get(`/api/catalog/pools/${id}`)).status()).toBe(
    404,
  );
  expect(
    (
      await context.request.put(`/api/admin/pool-drafts/${id}`, {
        headers,
        data: {
          title,
          config: { ...draft.config, adminNotes: "其他运营更新" },
          revision: 1,
          status: "draft",
        },
      })
    ).status(),
  ).toBe(200);
  await dialog.getByLabel("奖池内部备注", { exact: true }).fill("旧页面修改");
  await dialog
    .getByRole("button", { name: "保存草稿并检查", exact: true })
    .click();
  await expect(
    dialog.getByText("奖池草稿已被修改，请重新载入后再保存", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "保存草稿并检查", exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "重新载入", exact: true }).click();
  await expect(dialog.getByLabel("奖池内部备注", { exact: true })).toHaveValue(
    "其他运营更新",
  );
  await dialog.locator('.ant-select[aria-label="草稿状态"]').click();
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText("已归档", { exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "保存草稿并检查", exact: true })
    .click();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "的准备检查" }),
  ).toContainText("已保存修订 3");
  await dialog.getByRole("button", { name: /^关\s*闭$/ }).click();
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("已归档");
  await row.getByRole("button", { name: "维护草稿", exact: true }).click();
  await expect(dialog).not.toHaveClass(/ant-zoom-(?:appear|enter)/);
  await expect(dialog).toHaveCSS("transform", "none");
  await expect(dialog.getByLabel("奖池内部备注", { exact: true })).toHaveValue(
    "其他运营更新",
  );
  await dialog.locator('.ant-select[aria-label="草稿状态"]').click();
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText("草稿", { exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "保存草稿并检查", exact: true })
    .click();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "的准备检查" }),
  ).toContainText("已保存修订 4");
  await expect(page.locator(".ant-select-dropdown:visible")).toHaveCount(0);
  await page.screenshot({
    path: "test-results/admin-pool-drafts.png",
    fullPage: true,
  });

  const viewer = await browser.newContext({ storageState: viewerState });
  try {
    const viewPage = await viewer.newPage();
    await viewPage.goto("http://127.0.0.1:3412/pool-drafts");
    await expect(
      viewPage.getByRole("button", { name: "新建奖池草稿", exact: true }),
    ).toBeDisabled();
    await viewPage
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: "查看草稿", exact: true })
      .click();
    const viewDialog = viewPage.getByRole("dialog");
    await expect(
      viewDialog.getByLabel("奖池草稿名称", { exact: true }),
    ).toHaveValue(title);
    await expect(
      viewDialog.getByLabel("奖池草稿名称", { exact: true }),
    ).toBeDisabled();
    await expect(
      viewDialog.getByRole("button", { name: "保存草稿并检查", exact: true }),
    ).toBeDisabled();
    expect(
      (
        await viewer.request.put(
          `http://127.0.0.1:3412/api/admin/pool-drafts/${id}`,
          {
            headers,
            data: {
              title: "越权修改",
              config: draft.config,
              revision: 4,
              status: "draft",
            },
          },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await viewer.close();
  }
  expect(errors).toEqual([]);
});
