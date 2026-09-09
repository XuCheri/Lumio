import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
} from "@playwright/test";

type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
async function authenticate(
  browser: Browser,
  role: "owner" | "viewer",
): Promise<State> {
  // 显式空状态，防止 Playwright 当前用例的 owner 默认状态被后续 viewer 登录继承。
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  try {
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:3412/login");
    await page
      .getByLabel("账号", { exact: true })
      .fill(`${process.env.LUMIO_E2E_RUN_ID}-${role}`);
    await page.getByLabel("密码", { exact: true }).fill("LumioAdminTest2026!");
    const loginResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/admin/auth/login") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "登录", exact: true }).click();
    const response = await loginResponse;
    expect(response.status(), await response.text()).toBe(200);
    await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();
    return await context.storageState();
  } finally {
    await context.close();
  }
}

// 业务旅程复用通过真实 UI 登录获得的会话，避免每条测试重复消耗同一来源的登录限流。
// 登录／失败／退出仍由 admin.spec 独立验证。会话只存在内存，服务退出时清理测试账号。
export const test = base.extend<{}, { ownerState: State; viewerState: State }>({
  ownerState: [
    async ({ browser }, use) => {
      await use(await authenticate(browser, "owner"));
    },
    { scope: "worker" },
  ],
  viewerState: [
    async ({ browser }, use) => {
      await use(await authenticate(browser, "viewer"));
    },
    { scope: "worker" },
  ],
  storageState: async ({ ownerState }, use) => {
    await use(ownerState);
  },
});
