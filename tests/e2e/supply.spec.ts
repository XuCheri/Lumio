import { expect, test } from "@playwright/test";

test("商家、画师建档与刷新持久化；失败重试、归档和并发冲突恢复", async ({
  page,
  context,
}) => {
  const runId = process.env.LUMIO_E2E_RUN_ID;
  await page.goto("/login");
  await page.getByLabel("账号", { exact: true }).fill(`${runId}-owner`);
  await page.getByLabel("密码", { exact: true }).fill("LumioAdminTest2026!");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();

  for (const [path, label] of [
    ["merchants", "商家"],
    ["artists", "画师"],
  ]) {
    const name = `${runId}-${label}`;
    await page.getByRole("menuitem", { name: `${label}资料` }).click();
    await expect(
      page.getByRole("heading", { name: `${label}资料` }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: `新建${label}`, exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(`${label}名称`, { exact: true }).fill(name);
    await dialog
      .getByLabel("简介", { exact: true })
      .fill("可以刷新后查询的真实资料");

    // 真实 API 已写入但响应丢失；保持创建 ID，重试不可重复建档。
    await page.route(`**/api/admin/${path}`, async (route) => {
      if (route.request().method() === "POST") {
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        await route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({ message: "测试：响应丢失，请重试" }),
        });
      } else await route.continue();
    });
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("响应丢失");
    await expect(
      dialog.getByLabel(`${label}名称`, { exact: true }),
    ).toHaveValue(name);
    await page.unroute(`**/api/admin/${path}`);
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toHaveCount(1);
    await row.getByRole("button", { name: /^编\s*辑$/ }).click();
    await dialog
      .getByLabel("简介", { exact: true })
      .fill("当前页面未保存的修改");

    const list = await context.request.get(
      `/api/admin/${path}?q=${encodeURIComponent(name)}`,
    );
    const record = (await list.json()).items[0];
    const input = {
      displayName: record.displayName,
      bio: "另一位运营刚刚更新",
      status: record.status,
      revision: record.revision,
      ...(path === "merchants" ? { kind: record.kind } : {}),
    };
    const changed = await context.request.put(
      `/api/admin/${path}/${record.id}`,
      { headers: { origin: "http://127.0.0.1:3412" }, data: input },
    );
    expect(changed.status()).toBe(200);
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("其他操作修改");
    await dialog.getByRole("button", { name: "重新载入" }).click();
    await expect(dialog.getByLabel("简介", { exact: true })).toHaveValue(
      "另一位运营刚刚更新",
    );
    await dialog.getByTitle("使用中", { exact: true }).click();
    await page.getByTitle("已归档", { exact: true }).click();
    await expect(dialog.getByTitle("已归档", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("已归档");
    await page.reload();
    await expect(row).toContainText("已归档");
    await page
      .getByLabel(`搜索${label}名称`, { exact: true })
      .fill("不存在的资料");
    await page.getByRole("button", { name: /^搜\s*索$/, exact: true }).click();
    await expect(
      page.getByText("没有符合条件的资料", { exact: true }),
    ).toBeVisible();
    await page.getByLabel(`搜索${label}名称`, { exact: true }).fill(name);
    await page.getByRole("button", { name: /^搜\s*索$/, exact: true }).click();
    await expect(row).toBeVisible();
    if (path === "artists") {
      await page.route("**/api/admin/artists?**", (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "测试：资料暂时无法加载" }),
        }),
      );
      await page.getByRole("button", { name: "刷新列表" }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: "暂时无法加载" }),
      ).toBeVisible();
      await expect(page.getByRole("table")).toHaveCount(0);
      await page.unroute("**/api/admin/artists?**");
      const retried = page.waitForResponse(
        (response) =>
          response.url().includes("/api/admin/artists?") &&
          response.request().method() === "GET" &&
          response.status() === 200,
      );
      await page
        .getByRole("button", { name: /^重\s*试$/, exact: true })
        .click();
      await retried;
      await expect(row).toBeVisible();
    }
    await expect(page.locator(".ant-spin-container")).toHaveCSS("opacity", "1");
    await page.screenshot({
      path: `test-results/admin-${path}.png`,
      fullPage: true,
    });
  }
});
