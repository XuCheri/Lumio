import { randomUUID } from "node:crypto";
import { expect, type Locator } from "@playwright/test";
import { test } from "./fixtures";

const origin = "http://127.0.0.1:3412";
async function waitForModal(dialog: Locator) {
  await expect(dialog).toBeVisible();
  // Two stable frames can occur during Ant Design's zoom preparation phase.
  // Wait for the opening motion to finish before choosing a click coordinate.
  await expect(dialog).not.toHaveClass(/ant-zoom-(?:appear|enter)/);
  await expect(dialog).toHaveCSS("transform", "none");
}
test("平台双向维护多商家合作，响应丢失重试、并发冲突和解除恢复", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const runId = `${process.env.LUMIO_E2E_RUN_ID}-${randomUUID().slice(0, 8)}`;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();
  const merchants = [0, 1].map((index) => ({
    id: randomUUID(),
    displayName: `${runId}-合作商家${index}`,
    bio: "合作测试",
    status: "active",
    kind: "third_party",
  }));
  const artist = {
    id: randomUUID(),
    displayName: `${runId}-合作画师`,
    bio: "多商家合作测试",
    status: "active",
  };
  for (const merchant of merchants) {
    const response = await context.request.post("/api/admin/merchants", {
      headers: { origin },
      data: merchant,
    });
    expect(response.status()).toBe(201);
  }
  expect(
    (
      await context.request.post("/api/admin/artists", {
        headers: { origin },
        data: artist,
      })
    ).status(),
  ).toBe(201);
  const confirmation = page.getByRole("dialog", {
    name: "确认关联",
    exact: true,
  });

  // 从两个商家页面各自关联同一画师，第一笔在真实写入后故意丢失响应。
  for (const [index, merchant] of merchants.entries()) {
    await page.goto("/merchants");
    await page
      .getByRole("row")
      .filter({ hasText: merchant.displayName })
      .getByRole("button", { name: "合作画师" })
      .click();
    const drawer = page.getByRole("dialog", {
      name: `${merchant.displayName} · 合作画师`,
      exact: true,
    });
    await drawer.getByRole("button", { name: "关联画师", exact: true }).click();
    const picker = page.getByRole("dialog", {
      name: "选择合作画师",
      exact: true,
    });
    await waitForModal(picker);
    await picker
      .getByLabel("搜索可关联画师", { exact: true })
      .fill(artist.displayName);
    await picker.getByRole("button", { name: "搜索资料", exact: true }).click();
    await picker
      .getByRole("row")
      .filter({ hasText: artist.displayName })
      .getByRole("button", { name: /^选\s*择$/ })
      .click();
    await expect(confirmation).toContainText(artist.displayName);
    await waitForModal(confirmation);
    const path = `/api/admin/merchants/${merchant.id}/artists/${artist.id}`;
    if (index === 0) {
      await page.route(`**${path}`, async (route) => {
        if (route.request().method() !== "PUT") return route.continue();
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({ message: "测试：关联响应丢失，请重试" }),
        });
      });
      await confirmation
        .getByRole("button", { name: "确认操作", exact: true })
        .click();
      await expect(confirmation.getByRole("alert")).toContainText(
        "关联响应丢失",
      );
      await page.unroute(`**${path}`);
    }
    await confirmation
      .getByRole("button", { name: "确认操作", exact: true })
      .click();
    await expect(confirmation).toHaveCount(0);
    await expect(
      drawer.getByRole("row").filter({ hasText: artist.displayName }),
    ).toContainText("已关联");
  }

  await page.goto("/artists");
  const openArtist = async () =>
    page
      .getByRole("row")
      .filter({ hasText: artist.displayName })
      .getByRole("button", { name: "合作商家" })
      .click();
  await openArtist();
  const drawer = page.getByRole("dialog", {
    name: `${artist.displayName} · 合作商家`,
    exact: true,
  });
  const row = drawer
    .getByRole("row")
    .filter({ hasText: merchants[0]!.displayName });
  const other = drawer
    .getByRole("row")
    .filter({ hasText: merchants[1]!.displayName });
  await expect(row).toContainText("已关联");
  await expect(other).toContainText("已关联");
  await row.getByRole("button", { name: "解除关联" }).click();
  const unlink = page.getByRole("dialog", {
    name: "确认解除关联",
    exact: true,
  });
  await waitForModal(unlink);
  const path = `/api/admin/merchants/${merchants[0]!.id}/artists/${artist.id}`;
  expect(
    (
      await context.request.put(path, {
        headers: { origin },
        data: { status: "unlinked", revision: 1 },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await context.request.put(path, {
        headers: { origin },
        data: { status: "linked", revision: 2 },
      })
    ).status(),
  ).toBe(200);
  await unlink.getByRole("button", { name: "确认操作", exact: true }).click();
  await expect(unlink.getByRole("alert")).toContainText("合作关系已变化");
  await expect(
    unlink.getByRole("button", { name: "确认操作", exact: true }),
  ).toBeDisabled();
  await unlink.getByRole("button", { name: "刷新关系" }).click();
  await expect(unlink).toHaveCount(0);
  await row.getByRole("button", { name: "解除关联" }).click();
  await waitForModal(unlink);
  await unlink.getByRole("button", { name: "确认操作", exact: true }).click();
  await expect(unlink).toHaveCount(0);
  await expect(row).toContainText("已解除");
  await expect(other).toContainText("已关联");
  await page.reload();
  await openArtist();
  await expect(row).toContainText("已解除");
  await expect(other).toContainText("已关联");
  await expect(drawer.locator(".ant-spin-container")).toHaveCSS("opacity", "1");
  await page.screenshot({
    path: "test-results/admin-cooperations.png",
    fullPage: true,
  });

  // 列表失败不展示旧数据，可在同一面板重试加载。
  const listPattern = `**/api/admin/artists/${artist.id}/merchants?**`;
  await page.route(listPattern, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：合作列表加载失败" }),
    }),
  );
  await drawer.getByRole("button", { name: "刷新合作列表" }).click();
  await expect(
    drawer.getByRole("alert").filter({ hasText: "列表加载失败" }),
  ).toBeVisible();
  await expect(drawer.getByRole("table")).toHaveCount(0);
  await page.unroute(listPattern);
  await drawer.getByRole("button", { name: "重试加载" }).click();
  await expect(row).toContainText("已解除");
  await row.getByRole("button", { name: "恢复关联" }).click();
  await waitForModal(confirmation);
  await confirmation
    .getByRole("button", { name: "确认操作", exact: true })
    .click();
  await expect(confirmation).toHaveCount(0);
  await expect(row).toContainText("已关联");
  const result = await context.request.get(path);
  expect((await result.json()).relation.revision).toBe(5);

  const viewerContext = await browser.newContext({ storageState: viewerState });
  try {
    const viewerPage = await viewerContext.newPage();
    await viewerPage.goto(`${origin}/artists`);
    await viewerPage
      .getByRole("row")
      .filter({ hasText: artist.displayName })
      .getByRole("button", { name: "合作商家" })
      .click();
    const viewerDrawer = viewerPage.getByRole("dialog", {
      name: `${artist.displayName} · 合作商家`,
      exact: true,
    });
    for (const merchant of merchants)
      await expect(
        viewerDrawer.getByRole("row").filter({ hasText: merchant.displayName }),
      ).toContainText("已关联");
    await expect(
      viewerDrawer.getByRole("button", { name: "关联商家", exact: true }),
    ).toHaveCount(0);
    await expect(
      viewerDrawer.getByRole("button", { name: "解除关联", exact: true }),
    ).toHaveCount(0);
    expect(
      (
        await viewerContext.request.put(`${origin}${path}`, {
          headers: { origin },
          data: { status: "unlinked", revision: 5 },
        })
      ).status(),
    ).toBe(403);
    await viewerDrawer
      .getByRole("button", { name: "关闭", exact: true })
      .click();
    await expect(viewerDrawer).toHaveCount(0);
  } finally {
    await viewerContext.close();
  }
});
