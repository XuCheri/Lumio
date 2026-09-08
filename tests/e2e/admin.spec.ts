import { expect, test, type Page } from "@playwright/test";

const runId = process.env.LUMIO_E2E_RUN_ID;
const password = "LumioAdminTest2026!";
async function login(page: Page, role: "owner" | "viewer") {
  await page.goto("/login");
  await page.getByLabel("账号", { exact: true }).fill(`${runId}-${role}`);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();
}

test("匿名访问回到登录页；错误密码不会进入后台", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("账号", { exact: true }).fill(`${runId}-owner`);
  await page.getByLabel("密码", { exact: true }).fill("WrongPassword2026!");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "账号或密码错误" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("所有者登录、真实统计、刷新保留会话、查看账号及退出", async ({
  page,
  context,
}) => {
  const dashboardResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/dashboard") &&
      response.status() === 200,
  );
  await login(page, "owner");
  const dashboard = await (await dashboardResponse).json();
  const fixtureDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(process.env.LUMIO_E2E_DRAW_AT!));
  for (const label of ["总用户", "在售奖池", "今日抽取", "已发权益"]) {
    await expect(
      page.getByTestId(`stat-${label}`).locator(".ant-statistic-content-value"),
    ).toHaveText(
      label === "今日抽取" && fixtureDay !== dashboard.day ? "0" : "1",
    );
  }
  const cookie = (
    await context.cookies("http://127.0.0.1:3412/api/admin")
  ).find((entry) => entry.name === "lumio_admin_session");
  expect(cookie?.httpOnly).toBe(true);
  await page.reload();
  await expect(page.getByTestId("stat-今日抽取")).toBeVisible();
  await page.screenshot({
    path: "test-results/admin-dashboard.png",
    fullPage: true,
  });
  await page.getByRole("menuitem", { name: "后台账号" }).click();
  await expect(
    page.getByRole("cell", { name: `${runId}-owner`, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: `${runId}-viewer`, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/accounts");
  await expect(page).toHaveURL(/\/login$/);
});

test("只读账号隐藏受限菜单，直接访问受限地址仍被拒绝", async ({ page }) => {
  await login(page, "viewer");
  await expect(page.getByRole("menuitem", { name: "后台账号" })).toHaveCount(0);
  await page.goto("/accounts");
  await expect(
    page.getByRole("alert").filter({ hasText: "当前账号没有此操作权限" }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  for (const [path, label] of [
    ["merchants", "商家"],
    ["artists", "画师"],
  ]) {
    await page.goto(`/${path}`);
    await expect(
      page.getByRole("heading", { name: `${label}资料` }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: `新建${label}` }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^编\s*辑$/, exact: true }),
    ).toHaveCount(0);
  }
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
