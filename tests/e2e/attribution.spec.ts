import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
test.use({ actionTimeout: 15000 });

test("后台补录商家和有序多画师；响应丢失重试、刷新持久化、并发冲突与只读权限", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const prefix = `署名-${randomUUID().slice(0, 8)}`;
  const artists = [0, 1].map((i) => ({
    id: randomUUID(),
    displayName: `${prefix}-画师${i}`,
  }));
  const merchant = { id: randomUUID(), displayName: `${prefix}-商家` };
  const headers = { origin: "http://127.0.0.1:3412" };
  for (const [kind, profiles] of [
    ["artists", artists],
    ["merchants", [merchant]],
  ] as const)
    for (const profile of profiles) {
      const response = await context.request.post(`/api/admin/${kind}`, {
        headers,
        data: {
          ...profile,
          bio: "",
          status: "active",
          ...(kind === "merchants" ? { kind: "third_party" } : {}),
        },
      });
      expect(response.status()).toBe(201);
    }
  await page.goto("/products");
  const row = page.getByRole("row").filter({ hasText: "Integration item 0" });
  await expect(row).toContainText("待补录");
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  const dialog = page.getByRole("dialog");
  for (const artist of artists) {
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
  }
  await dialog.getByText("Integration item 0", { exact: true }).click();
  await dialog.getByRole("button", { name: "上移第 2 位画师" }).click();
  await page.route("**/api/admin/attribution/products/*", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ message: "测试：保存响应丢失" }),
    });
  });
  await dialog.getByRole("button", { name: /^保\s*存$/, exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("保存响应丢失");
  await page.unroute("**/api/admin/attribution/products/*");
  await dialog.getByRole("button", { name: /^保\s*存$/, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(row).toContainText(
    `${artists[1]!.displayName}、${artists[0]!.displayName}`,
  );
  const list = await context.request.get(
    "/api/admin/attribution/products?q=Integration%20item%200",
  );
  const product = (await list.json()).items[0];
  expect(product.revision).toBe(2);
  await row.getByRole("button", { name: /^编\s*辑$/ }).click();
  expect(
    (
      await context.request.put(
        `/api/admin/attribution/products/${product.id}`,
        { headers, data: { revision: 2, artistIds: [artists[0]!.id] } },
      )
    ).status(),
  ).toBe(200);
  await dialog.getByRole("button", { name: /^保\s*存$/, exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("其他操作修改");
  await dialog.getByRole("button", { name: "重新载入" }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: /^保\s*存$/, exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("menuitem", { name: "奖池归属" }).click();
  const poolRow = page.getByRole("row").filter({ hasText: "Integration pool" });
  await poolRow.getByRole("button", { name: /^编\s*辑$/ }).click();
  await dialog.getByRole("combobox", { name: "负责商家" }).click();
  await dialog
    .getByRole("combobox", { name: "负责商家" })
    .fill(merchant.displayName);
  await page
    .getByTitle(`${merchant.displayName} (${merchant.id.slice(0, 8)})`, {
      exact: true,
    })
    .click();
  await dialog.getByRole("button", { name: /^保\s*存$/, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(poolRow).toContainText(merchant.displayName);
  const catalog = await context.request.get(
    "http://127.0.0.1:3411/api/catalog/pools",
  );
  const pool = (await catalog.json())[0];
  expect(pool.merchant.id).toBe(merchant.id);
  expect(pool.artists.map((a: { id: string }) => a.id)).toEqual([
    artists[0]!.id,
  ]);
  await page.screenshot({
    path: "test-results/admin-attribution.png",
    fullPage: true,
  });
  const readOnly = await browser.newContext({ storageState: viewerState });
  try {
    const view = await readOnly.newPage();
    await view.goto("http://127.0.0.1:3412/products");
    await expect(
      view
        .getByRole("row")
        .filter({ hasText: "Integration item 0" })
        .getByRole("button", { name: /^编\s*辑$/ }),
    ).toBeDisabled();
  } finally {
    await readOnly.close();
  }
});
