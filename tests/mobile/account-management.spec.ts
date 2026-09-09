import { randomInt } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reserveAuthRequests } from "./login-pacing";

type Account = Awaited<ReturnType<typeof createProfileFixture>>;
const test = base.extend<{
  account: Account;
  newPhone: string;
  otpSends: number;
}>({
  otpSends: [0, { option: true }],
  newPhone: async ({}, use) => {
    await use(`198${String(randomInt(100_000_000)).padStart(8, "0")}`);
  },
  account: async ({ newPhone, otpSends }, use) => {
    await reserveAuthRequests(3, otpSends);
    const account = await createProfileFixture("账号操作测试", 111);
    try {
      await use(account);
    } finally {
      await account.clearChallenges([account.user.phone!, newPhone]);
      await account.cleanup();
    }
  },
});
test.setTimeout(90_000);
const newPassword = "AccountNew2026!";

async function login(page: Page, account: Account) {
  await page.goto("/login");
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto("/settings");
  await expect(page.getByText("修改密码", { exact: true })).toBeVisible();
}
async function passwordForm(page: Page, oldPassword: string) {
  await page.getByText("修改密码", { exact: true }).click();
  await page.getByPlaceholder("请输入原密码").fill(oldPassword);
  await page.getByPlaceholder("设置新密码", { exact: true }).fill(newPassword);
  await page.getByPlaceholder("确认新密码", { exact: true }).fill(newPassword);
}
async function storedTokens(page: Page) {
  return page.evaluate(() => localStorage.getItem("lumio-auth-token"));
}
async function identity(page: Page) {
  return page.evaluate(async () => {
    const raw = localStorage.getItem("lumio-auth-token");
    if (!raw) return null;
    const response = await fetch("/api/auth/me", {
      headers: { authorization: `Bearer ${JSON.parse(raw).accessToken}` },
    });
    if (!response.ok) return null;
    const { id, phone } = await response.json();
    return { id, phone };
  });
}
async function submit(page: Page, path: string, button: string) {
  const response = page.waitForResponse((r) =>
    r.url().endsWith(`/api/auth/${path}`),
  );
  await page.getByRole("button", { name: button, exact: true }).click();
  return response;
}
function countRefreshes(page: Page) {
  let count = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/auth/refresh")) count++;
  });
  return () => count;
}
async function logout(page: Page) {
  await page.goto("/profile");
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "登录 / 注册", exact: true }),
  ).toBeVisible();
}

test("游客直接打开改密和换号页面，必须先登录", async ({ page }) => {
  for (const route of ["/change-password", "/change-phone"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("button", { name: "保存", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "确认换绑", exact: true }),
    ).toHaveCount(0);
  }
});

test("原密码填错保留会话，修正后成功，新密码能登录原账号", async ({
  page,
  account,
}) => {
  await login(page, account);
  const tokens = await storedTokens(page);
  const refreshes = countRefreshes(page);
  await passwordForm(page, "WrongOld2026!");
  expect((await submit(page, "password/change", "保存")).status()).toBe(400);
  await expect(page.getByRole("alert")).toContainText("原密码不正确");
  await expect(page).toHaveURL(/\/change-password$/);
  expect(refreshes()).toBe(0);
  expect((await storedTokens(page)) === tokens).toBe(true);
  expect((await account.readUser()).passwordHash).toBe(
    account.user.passwordHash,
  );
  expect(await identity(page)).toEqual({
    id: account.user.id,
    phone: account.user.phone,
  });
  await page.screenshot({
    path: "test-results/mobile-account-password-error.png",
    fullPage: true,
  });

  await page.getByPlaceholder("请输入原密码").fill(account.password);
  expect((await submit(page, "password/change", "保存")).status()).toBe(201);
  await expect(page.getByRole("alert")).toContainText("密码已修改");
  await expect(page).toHaveURL(/\/settings$/);
  expect((await storedTokens(page)) === tokens).toBe(true);
  expect(await account.passwordMatches(newPassword)).toBe(true);
  await logout(page);
  await page.goto("/login");
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  expect((await submit(page, "login", "登录")).status()).toBe(401);
  await expect(page.getByRole("alert")).toContainText("密码");
  await page.getByPlaceholder("请输入密码").fill(newPassword);
  expect((await submit(page, "login", "登录")).status()).toBe(201);
  await expect(page).not.toHaveURL(/\/login$/);
  expect(await identity(page)).toEqual({
    id: account.user.id,
    phone: account.user.phone,
  });
});

test.describe("换号验证码", () => {
  test.use({ otpSends: 1 });
  test("验证码填错保留会话，修正后换号并用新手机号登录原账号", async ({
    page,
    account,
    newPhone,
  }) => {
    await login(page, account);
    const tokens = await storedTokens(page);
    const refreshes = countRefreshes(page);
    await page.getByText("换绑手机号", { exact: true }).click();
    await page.getByPlaceholder("请输入新手机号").fill(newPhone);
    const sent = page.waitForResponse((r) =>
      r.url().endsWith("/api/auth/otp/send"),
    );
    await page.getByText("获取验证码", { exact: true }).click();
    const response = await sent;
    expect(response.status()).toBe(201);
    const code = (await response.json()).devCode as string;
    expect(code).toMatch(/^\d{6}$/);
    await page
      .getByPlaceholder("请输入验证码")
      .fill(code === "000000" ? "111111" : "000000");
    expect((await submit(page, "phone/change", "确认换绑")).status()).toBe(400);
    await expect(page.getByRole("alert")).toContainText("验证码错误或已过期");
    await expect(page).toHaveURL(/\/change-phone$/);
    await expect(page.getByPlaceholder("请输入新手机号")).toHaveValue(newPhone);
    expect(refreshes()).toBe(0);
    expect((await storedTokens(page)) === tokens).toBe(true);
    expect((await account.readUser()).phone).toBe(account.user.phone);
    expect(await identity(page)).toEqual({
      id: account.user.id,
      phone: account.user.phone,
    });
    await page.getByPlaceholder("请输入验证码").fill(code);
    expect((await submit(page, "phone/change", "确认换绑")).status()).toBe(201);
    await expect(page).toHaveURL(/\/settings$/);
    await page.reload();
    await expect(
      page.getByText(`${newPhone.slice(0, 3)}****${newPhone.slice(-4)}`, {
        exact: true,
      }),
    ).toBeVisible();
    expect(await identity(page)).toEqual({
      id: account.user.id,
      phone: newPhone,
    });
    expect((await account.readUser()).phone).toBe(newPhone);
    await logout(page);
    await login(page, {
      ...account,
      user: { ...account.user, phone: newPhone },
    });
    expect(await identity(page)).toEqual({
      id: account.user.id,
      phone: newPhone,
    });
  });
});

test("访问令牌失效后真实刷新一次，业务校验失败仍允许修正", async ({
  page,
  account,
}) => {
  await login(page, account);
  await passwordForm(page, "WrongOld2026!");
  const tokens = await storedTokens(page);
  const refreshes = countRefreshes(page);
  let expired = false;
  // 仅注入首次访问令牌失效；refresh 与后续改密均经过真实 API / PostgreSQL。
  await page.route("**/api/auth/password/change", async (route) => {
    if (!expired) {
      expired = true;
      await route.fulfill({
        status: 401,
        json: { message: "test access expiry" },
      });
    } else await route.continue();
  });
  const refreshed = page.waitForResponse((r) =>
    r.url().endsWith("/api/auth/refresh"),
  );
  const invalid = page.waitForResponse(
    (r) => r.url().endsWith("/api/auth/password/change") && r.status() === 400,
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await refreshed).status()).toBe(201);
  await invalid;
  await expect(page.getByRole("alert")).toContainText("原密码不正确");
  await expect(page).toHaveURL(/\/change-password$/);
  expect(refreshes()).toBe(1);
  expect((await storedTokens(page)) !== tokens).toBe(true);
  expect(await identity(page)).toEqual({
    id: account.user.id,
    phone: account.user.phone,
  });
  expect((await account.readUser()).passwordHash).toBe(
    account.user.passwordHash,
  );
  await page.getByPlaceholder("请输入原密码").fill(account.password);
  expect((await submit(page, "password/change", "保存")).status()).toBe(201);
  await expect(page).toHaveURL(/\/settings$/);
  expect(refreshes()).toBe(1);
});

test("离开改密页面后晚到的成功响应不会把当前页面再次退回", async ({
  page,
  account,
}) => {
  await login(page, account);
  await passwordForm(page, account.password);
  let release!: () => void, started!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetched = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route("**/api/auth/password/change", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    started();
    await released;
    await route.fulfill({ response });
  });
  try {
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await fetched;
    await expect(
      page.getByRole("button", { name: "保存", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "返回", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.clock.install();
    const finished = page.waitForResponse((r) =>
      r.url().endsWith("/api/auth/password/change"),
    );
    release();
    await finished;
    // 屏障确保响应已进入 fetch/React 的微任务队列，再推进 900ms 自动返回计时器。
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
    await page.clock.runFor(1_000);
    await expect(page).toHaveURL(/\/settings$/);
    expect(await identity(page)).toEqual({
      id: account.user.id,
      phone: account.user.phone,
    });
    expect(await account.passwordMatches(newPassword)).toBe(true);
  } finally {
    release();
  }
});
