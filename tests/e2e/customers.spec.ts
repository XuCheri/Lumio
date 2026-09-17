import { expect } from "@playwright/test";
import { test } from "./fixtures";
const runId = process.env.LUMIO_E2E_RUN_ID;

test("所有者从用户余额核对订单、流水与权益，筛选、刷新和重试", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));
  await page.goto("/users");
  await expect(
    page.getByRole("heading", { name: "用户查询", exact: true }),
  ).toBeVisible();
  await page.getByLabel("搜索用户", { exact: true }).fill(`${runId}-客户`);
  await page.getByLabel("搜索用户", { exact: true }).press("Enter");
  await expect(
    page.getByRole("cell", { name: "138****1234", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: new RegExp(`${runId}-客户`) }).click();
  await expect(
    page.getByRole("heading", { name: "用户详情", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("1310 钻石 / 0 张抽奖券", { exact: true }),
  ).toBeVisible();
  const userUrl = page.url();
  const topupResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/admin/orders/${runId}-topup` &&
      response.request().method() === "GET",
  );
  await page.getByRole("link", { name: `${runId}-topup`, exact: true }).click();
  const response = await topupResponse;
  expect(response.status()).toBe(200);
  const topupBody = await response.json();
  expect(topupBody.id).toBe(`${runId}-topup`);
  expect(topupBody.externalId).toBe(`${runId}-channel-transaction`);
  expect(JSON.stringify(topupBody)).not.toContain("SECRET_TEST_RECEIPT");
  expect(JSON.stringify(topupBody)).not.toMatch(
    /"(?:raw|receipt|appAccountToken|token|passwordHash)"\s*:/i,
  );
  await expect(
    page.getByRole("heading", { name: "订单详情", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("¥30.00", { exact: true })).toBeVisible();
  await expect(
    page.getByText(`${runId}-channel-transaction`, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "+300", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("订单充值到账", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "1290", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "1310", exact: true }),
  ).toHaveCount(0);
  await page.locator(".ant-spin-spinning").waitFor({ state: "hidden" });
  await page.screenshot({
    path: "test-results/customer-order.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: new RegExp(`${runId}-客户`) }).click();
  await page.getByRole("tab", { name: "余额流水（4）" }).click();
  await expect(
    page.getByRole("cell", { name: "-10", exact: true }),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "流水类型" }).click();
  await page.getByTitle("抽取扣款", { exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "+300", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("cell", { name: "-10", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "权益（1）" }).click();
  await expect(page.getByText("已确认", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("1310 钻石 / 0 张抽奖券", { exact: true }),
  ).toBeVisible();
  await page.route("**/api/admin/users/*", async (route) => {
    if (/\/api\/admin\/users\/[^/?]+$/.test(route.request().url())) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "查询暂时不可用" }),
      });
      await page.unroute("**/api/admin/users/*");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "刷新用户", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "查询暂时不可用" }),
  ).toBeVisible();
  await expect(
    page.getByText("1310 钻石 / 0 张抽奖券", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /^重\s*试$/ }).click();
  await expect(
    page.getByText("1310 钻石 / 0 张抽奖券", { exact: true }),
  ).toBeVisible();
  await page.goto("/orders");
  await page.getByLabel("搜索订单号", { exact: true }).fill(`${runId}-pending`);
  await page.getByLabel("搜索订单号", { exact: true }).press("Enter");
  await expect(
    page.getByRole("cell", { name: "legacy_kind / legacy_sku", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: `${runId}-topup`, exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("link", { name: `${runId}-pending`, exact: true })
    .click();
  await expect(page.getByText("无支付记录", { exact: true })).toBeVisible();
  await expect(page.getByText("legacy_sku", { exact: true })).toBeVisible();
  await expect(page.getByText("暂无记录", { exact: true })).toBeVisible();
  await page.goto(userUrl);
  await page.getByRole("tab", { name: "余额流水（4）" }).click();
  const memberRow = page.getByRole("row").filter({ hasText: "会员订单赠钻" });
  await expect(
    memberRow.getByRole("cell", { name: "1310", exact: true }),
  ).toBeVisible();
  const memberOrder = memberRow.getByRole("link", { name: "查看关联订单" });
  await expect(memberOrder).toHaveAttribute(
    "href",
    `/orders?id=${runId}-member`,
  );
  await memberOrder.click();
  await expect(page).toHaveURL(new RegExp(`/orders\\?id=${runId}-member$`));
  await expect(page.getByText("test_member", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "+20", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "1310", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "+300", exact: true }),
  ).toHaveCount(0);
  await page.goto(userUrl);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByText("1310 钻石 / 0 张抽奖券", { exact: true }),
  ).toBeVisible();
  await page.locator(".ant-spin-spinning").waitFor({ state: "hidden" });
  await page.screenshot({
    path: "test-results/customer-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("viewer 隐藏用户和订单菜单，直接访问查询仍被拒绝", async ({
  page,
  viewerState,
}) => {
  await page.context().clearCookies();
  await page.context().addCookies(viewerState.cookies);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "用户查询", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("menuitem", { name: "订单查询", exact: true }),
  ).toHaveCount(0);
  for (const url of [
    "/users",
    "/orders",
    "/users?id=missing",
    "/orders?id=missing",
  ]) {
    await page.goto(url);
    await expect(
      page.getByRole("alert").filter({ hasText: "当前账号没有此操作权限" }),
    ).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
  }
});
