import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { createPoolPublishingFixture } from "../../services/api/src/testing/pool-publishing-fixture";

test.use({ actionTimeout: 15000 });
test("正式发布：响应丢失重试、版本历史、停售和 viewer 只读", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const cookie = (await context.cookies())
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  const fixture = await createPoolPublishingFixture(
    (path, init = {}) =>
      fetch("http://127.0.0.1:3412/api" + path, {
        ...init,
        headers: { cookie, ...init.headers },
      }),
    "http://127.0.0.1:3412",
  );
  const path = `/api/admin/pool-drafts/${fixture.id}`;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/pool-drafts");
  await page
    .getByRole("row")
    .filter({ hasText: fixture.title })
    .getByRole("button", { name: "维护草稿" })
    .click();
  const dialog = page.getByRole("dialog");
  const publishing = dialog.getByRole("region", { name: "奖池发布管理" });
  await expect(publishing).toContainText("尚未发布");
  await page.route(`**${path}/publish`, async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：发布响应丢失" }),
    });
  });
  async function publish() {
    await publishing
      .getByRole("button", { name: "发布保存的奖池版本", exact: true })
      .click();
    await page.getByRole("button", { name: "确认发布", exact: true }).click();
  }
  await publish();
  await expect(publishing.getByRole("alert")).toContainText("发布响应丢失");
  await page.unroute(`**${path}/publish`);
  await publish();
  await expect(publishing).toContainText("正在开售 · 第 1 版");
  expect(
    await (await context.request.get(path + "/publications")).json(),
  ).toHaveLength(1);
  await dialog
    .getByLabel("奖池草稿名称", { exact: true })
    .fill(fixture.title + "第二版");
  await expect(
    publishing.getByRole("button", { name: "发布保存的奖池版本", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole("spinbutton", { name: "奖池单抽价格", exact: true })
    .fill("15");
  await dialog
    .getByRole("button", { name: "保存草稿并检查", exact: true })
    .click();
  await expect(
    dialog.getByText("已保存修订 2 的准备检查", { exact: true }),
  ).toBeVisible();
  await publish();
  await expect(publishing).toContainText("正在开售 · 第 2 版");
  await expect(
    publishing.getByRole("row").filter({ hasText: "第 2 版" }),
  ).toContainText("15 钻石");
  await expect(
    publishing.getByRole("row").filter({ hasText: "第 1 版" }),
  ).toContainText("12 钻石");
  await publishing.getByRole("button", { name: "切换奖池开售状态" }).click();
  await page.getByRole("button", { name: "确认开售状态", exact: true }).click();
  await expect(publishing).toContainText("已停售 · 第 2 版");
  expect(
    (await context.request.get(`/api/catalog/pools/${fixture.id}`)).status(),
  ).toBe(404);
  await publishing.getByRole("button", { name: "切换奖池开售状态" }).click();
  await page.getByRole("button", { name: "确认开售状态", exact: true }).click();
  await expect(publishing).toContainText("正在开售 · 第 2 版");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await publishing.scrollIntoViewIfNeeded();
  await expect(
    publishing.getByRole("row").filter({ hasText: "第 1 版" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/admin-pool-publishing.png",
    fullPage: true,
  });
  await dialog.getByRole("button", { name: /^关\s*闭$/ }).click();
  await page.reload();
  await page
    .getByRole("row")
    .filter({ hasText: fixture.title })
    .getByRole("button", { name: "维护草稿" })
    .click();
  await expect(publishing).toContainText("正在开售 · 第 2 版");
  const readOnly = await browser.newContext({ storageState: viewerState });
  try {
    const view = await readOnly.newPage();
    await view.goto("http://127.0.0.1:3412/pool-drafts");
    await view
      .getByRole("row")
      .filter({ hasText: fixture.title })
      .getByRole("button", { name: "查看草稿" })
      .click();
    await expect(
      view.getByRole("button", { name: "切换奖池开售状态" }),
    ).toBeDisabled();
    expect(
      (
        await readOnly.request.post(
          "http://127.0.0.1:3412" + path + "/publish",
          {
            headers: { origin: "http://127.0.0.1:3412" },
            data: {
              requestId: randomUUID(),
              draftRevision: 2,
              poolRevision: 4,
            },
          },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await readOnly.close();
  }
  expect(errors).toEqual([]);
});
