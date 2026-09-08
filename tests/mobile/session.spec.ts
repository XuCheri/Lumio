import { expect, test as base, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

type Account = Awaited<ReturnType<typeof createProfileFixture>>;
const test = base.extend<{ accounts: [Account, Account] }>({
  accounts: async ({}, use) => {
    await reservePasswordLogins(2);
    const a = await createProfileFixture("会话测试甲", 111);
    try {
      const b = await createProfileFixture("会话测试乙", 222);
      try {
        await use([a, b]);
      } finally {
        await b.cleanup();
      }
    } finally {
      await a.cleanup();
    }
  },
});
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((yes) => {
    resolve = yes;
  });
  return { resolve, promise };
}
async function submitLogin(page: Page, account: Account) {
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByText("登录", { exact: true }).click();
}
async function login(page: Page, account: Account) {
  await page.goto("/login");
  await submitLogin(page, account);
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(
    page.getByText(account.user.nickname, { exact: true }),
  ).toBeVisible();
}
async function storedIdentity(page: Page) {
  return page.evaluate(async () => {
    const raw = localStorage.getItem("lumio-auth-token");
    if (!raw) return null;
    const response = await fetch("/api/auth/me", {
      headers: { Authorization: `Bearer ${JSON.parse(raw).accessToken}` },
    });
    return response.ok ? (await response.json()).id : null;
  });
}

test("忽略旧模拟身份，正式环境无模拟第三方入口，游客退出受保护页面的登录引导", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "lumio-session",
      JSON.stringify({
        state: {
          isAuthed: true,
          user: { id: "fake", nickname: "旧模拟用户" },
          phone: "13900000000",
        },
        version: 0,
      }),
    ),
  );
  await page.goto("/profile/edit");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("其他方式登录", { exact: true })).toHaveCount(0);
  await expect(page.getByText("旧模拟用户", { exact: true })).toHaveCount(0);
  await page.getByText("游客浏览", { exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/bind-phone");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("完成绑定并进入", { exact: true })).toHaveCount(
    0,
  );
  expect(await storedIdentity(page)).toBeNull();
});

test("错误密码可重试；刷新页面向服务端恢复身份，过期访问令牌真实轮换", async ({
  page,
  accounts: [a],
}) => {
  await page.goto("/login");
  await submitLogin(page, { ...a, password: "WrongPassword12" });
  await expect(page.getByRole("alert")).toContainText("密码");
  await page.getByPlaceholder("请输入密码").fill(a.password);
  await page.getByText("登录", { exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(page.getByText(a.user.nickname, { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const token = JSON.parse(localStorage.getItem("lumio-auth-token")!);
    token.accessToken = "expired-access-for-test";
    localStorage.setItem("lumio-auth-token", JSON.stringify(token));
  });
  let refreshes = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/auth/refresh")) refreshes++;
  });
  const refreshed = page.waitForResponse((response) =>
    response.url().endsWith("/api/auth/refresh"),
  );
  await page.reload();
  expect((await refreshed).status()).toBe(201);
  await expect(page.getByText(a.user.nickname, { exact: true })).toBeVisible();
  expect(refreshes).toBe(1);
  expect(await storedIdentity(page)).toBe(a.user.id);
  await page.getByRole("button", { name: "账号设置", exact: true }).click();
  await expect(page.getByText("第三方账号", { exact: true })).toHaveCount(0);
});

test("恢复登录遇到网络故障保留凭证，可见重试后恢复真实身份", async ({
  page,
  accounts: [a],
}) => {
  await login(page, a);
  await page.route("**/api/auth/me", (route) => route.abort("failed"));
  await page.reload();
  await expect(
    page.getByRole("button", { name: "重试登录状态" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      Boolean(localStorage.getItem("lumio-auth-token")),
    ),
  ).toBe(true);
  await expect(page.getByText(a.user.nickname, { exact: true })).toHaveCount(0);
  await page.unroute("**/api/auth/me");
  await page.getByRole("button", { name: "重试登录状态" }).click();
  await expect(page.getByText(a.user.nickname, { exact: true })).toBeVisible();
  expect(await storedIdentity(page)).toBe(a.user.id);
});

test("服务端拒绝刷新令牌后清除身份、凭证和账户入口", async ({
  page,
  accounts: [a],
}) => {
  await login(page, a);
  await page.evaluate(() =>
    localStorage.setItem(
      "lumio-auth-token",
      JSON.stringify({
        accessToken: "invalid-access",
        refreshToken: "invalid-refresh",
      }),
    ),
  );
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("登录已过期，请重新登录");
  await expect(
    page.getByRole("button", { name: "登录 / 注册", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "编辑资料", exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("lumio-auth-token")))
    .toBeNull();
});

test("退出请求晚到不影响新账号，页面立即变成游客", async ({
  page,
  accounts: [a, b],
}) => {
  await login(page, a);
  await expect(page.getByText("111", { exact: true })).toBeVisible();
  const release = deferred(),
    started = deferred(),
    completed = deferred();
  await page.route("**/api/auth/logout", async (route) => {
    const response = await route.fetch();
    started.resolve();
    await release.promise;
    await route.fulfill({ response });
    completed.resolve();
  });
  try {
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await started.promise;
    await expect(
      page.getByRole("button", { name: "登录 / 注册", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("111", { exact: true })).toHaveCount(0);
    await page
      .getByRole("button", { name: "登录 / 注册", exact: true })
      .click();
    await submitLogin(page, b);
    await expect(
      page.getByText(b.user.nickname, { exact: true }),
    ).toBeVisible();
    release.resolve();
    await completed.promise;
    expect(await storedIdentity(page)).toBe(b.user.id);
    await expect(page.getByText("222", { exact: true })).toBeVisible();
    await expect(page.getByText("111", { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByText(b.user.nickname, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(a.user.nickname, { exact: true })).toHaveCount(
      0,
    );
  } finally {
    release.resolve();
  }
});

test("旧账号刷新结果晚到，不能覆盖切换后的账号，废弃令牌被撤销", async ({
  page,
  accounts: [a, b],
}) => {
  await login(page, a);
  const release = deferred(),
    started = deferred();
  let injected = false;
  let discardedRefresh = "";
  // 仅注入访问令牌过期响应；刷新与登录仍由真实 API / PostgreSQL 完成。
  await page.route("**/api/me/wallet", async (route) => {
    if (!injected) {
      injected = true;
      await route.fulfill({
        status: 401,
        json: { message: "test access expiry" },
      });
    } else await route.continue();
  });
  await page.route("**/api/auth/refresh", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    discardedRefresh = (await response.json()).refreshToken;
    started.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await page.reload();
    await started.promise;
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await page
      .getByRole("button", { name: "登录 / 注册", exact: true })
      .click();
    await submitLogin(page, b);
    await expect(
      page.getByText(b.user.nickname, { exact: true }),
    ).toBeVisible();
    const revoked = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/auth/logout") &&
        response.request().postDataJSON()?.refreshToken === discardedRefresh,
    );
    release.resolve();
    expect((await revoked).status()).toBe(201);
    expect(await storedIdentity(page)).toBe(b.user.id);
    await expect(page.getByText("222", { exact: true })).toBeVisible();
    await expect(page.getByText("111", { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByText(b.user.nickname, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(a.user.nickname, { exact: true })).toHaveCount(
      0,
    );
    await page.screenshot({
      path: "test-results/mobile-session-switch.png",
      fullPage: true,
    });
  } finally {
    release.resolve();
  }
});

test("离开登录页后晚到的成功结果不会偷偷登录", async ({
  page,
  accounts: [a],
}) => {
  const release = deferred(),
    started = deferred();
  await page.route("**/api/auth/login", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    started.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await page.goto("/login");
    await submitLogin(page, a);
    await started.promise;
    await page.getByText("游客浏览", { exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    const revoked = page.waitForResponse((response) =>
      response.url().endsWith("/api/auth/logout"),
    );
    release.resolve();
    expect((await revoked).status()).toBe(201);
    expect(await storedIdentity(page)).toBeNull();
    await page.goto("/profile");
    await expect(
      page.getByRole("button", { name: "登录 / 注册", exact: true }),
    ).toBeVisible();
  } finally {
    release.resolve();
  }
});
