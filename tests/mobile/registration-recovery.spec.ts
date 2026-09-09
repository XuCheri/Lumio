import { expect, test as base, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { createRegistrationFixture } from "../../services/api/src/testing/registration-fixture";
import { reserveAuthRequests } from "./login-pacing";

const test = base.extend<{
  account: Awaited<ReturnType<typeof createProfileFixture>>;
  fresh: ReturnType<typeof createRegistrationFixture>;
}>({
  account: async ({}, use) => {
    await reserveAuthRequests(3, 2);
    const f = await createProfileFixture("恢复测试旅人", 321);
    try {
      await use(f);
    } finally {
      await f.clearChallenges([f.user.phone!]);
      await f.cleanup();
    }
  },
  fresh: async ({ account: _account }, use) => {
    const f = createRegistrationFixture();
    try {
      await use(f);
    } finally {
      await f.cleanup();
    }
  },
});
test.setTimeout(100_000);
const password = "Register2026!",
  nextPassword = "Recover2026!";
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((yes) => {
    resolve = yes;
  });
  return { resolve, promise };
}
const responseFor = (page: Page, path: string) =>
  page.waitForResponse((r) => r.url().endsWith(`/api/auth/${path}`));
async function sendCode(page: Page) {
  const sent = responseFor(page, "otp/send");
  await page.getByRole("button", { name: "获取验证码", exact: true }).click();
  const response = await sent;
  expect(response.status()).toBe(201);
  const { devCode } = await response.json();
  expect(devCode).toMatch(/^\d{6}$/);
  await expect(page.getByPlaceholder("请输入验证码")).toHaveValue(devCode);
  return devCode as string;
}
async function registerForm(page: Page, phone: string) {
  await page.goto("/register");
  await page
    .getByRole("textbox", { name: "请输入手机号", exact: true })
    .fill(phone);
  await page.getByPlaceholder("设置登录密码").fill(password);
}
async function resetForm(page: Page, phone: string) {
  await page.goto("/login");
  await page.getByText("忘记密码?", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "请输入手机号", exact: true })
    .fill(phone);
  await page.getByPlaceholder("设置新密码", { exact: true }).fill(nextPassword);
  await page.getByPlaceholder("确认新密码", { exact: true }).fill(nextPassword);
}
async function identity(page: Page) {
  return page.evaluate(async () => {
    const raw = localStorage.getItem("lumio-auth-token");
    if (!raw) return null;
    const response = await fetch("/api/auth/me", {
      headers: { authorization: `Bearer ${JSON.parse(raw).accessToken}` },
    });
    return response.ok ? (await response.json()).id : null;
  });
}

test("注册验证协议和验证码，成功后创建真实账户并保持刷新后的身份", async ({
  page,
  fresh,
}) => {
  const phone = fresh.phones[0]!;
  await page.goto("/profile");
  await page.getByRole("button", { name: "账号设置", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByText("去注册", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "请输入手机号", exact: true })
    .fill(phone);
  await page.getByPlaceholder("设置登录密码").fill(password);
  await expect(
    page.getByRole("button", { name: "注册并登录", exact: true }),
  ).toBeDisabled();
  const code = await sendCode(page);
  await page
    .getByText("我已阅读并同意", { exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByPlaceholder("请输入验证码")
    .fill(code === "000000" ? "111111" : "000000");
  const invalid = responseFor(page, "register");
  await page.getByRole("button", { name: "注册并登录", exact: true }).click();
  expect((await invalid).status()).toBe(401);
  await expect(page.getByRole("alert")).toContainText("验证码错误或已过期");
  expect(await fresh.readUser(phone)).toBeNull();
  expect(await identity(page)).toBeNull();
  await page.screenshot({
    path: "test-results/mobile-registration-error.png",
    fullPage: true,
  });
  await page.getByPlaceholder("请输入验证码").fill(code);
  const registered = responseFor(page, "register");
  await page.getByRole("button", { name: "注册并登录", exact: true }).click();
  expect((await registered).status()).toBe(201);
  await expect(page).toHaveURL(/\/settings$/);
  const created = await fresh.readAccount(phone);
  expect(created?.wallet?.diamonds).toBe(0);
  expect(created?.membership).not.toBeNull();
  expect(created?.refreshSessions).toHaveLength(1);
  await page.goto("/profile");
  await expect(
    page.getByText(`旅人${phone.slice(-4)}`, { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(`旅人${phone.slice(-4)}`, { exact: true }),
  ).toBeVisible();
  expect(await identity(page)).toBe(created?.id);
});

test("找回密码允许修正验证码，撤销旧刷新会话后以新密码登录同一账号", async ({
  page,
  account,
}) => {
  const phone = account.user.phone!;
  const prior = await page.request.post("/api/auth/login", {
    data: { phone, password: account.password },
  });
  expect(prior.status()).toBe(201);
  const oldRefresh = (await prior.json()).refreshToken;
  await resetForm(page, phone);
  const code = await sendCode(page);
  await page
    .getByPlaceholder("请输入验证码")
    .fill(code === "000000" ? "111111" : "000000");
  const invalid = responseFor(page, "password/reset");
  await page.getByRole("button", { name: "重置密码", exact: true }).click();
  expect((await invalid).status()).toBe(401);
  await expect(page.getByRole("alert")).toContainText("验证码错误或已过期");
  expect(await account.passwordMatches(account.password)).toBe(true);
  await page.getByPlaceholder("请输入验证码").fill(code);
  const reset = responseFor(page, "password/reset");
  await page.getByRole("button", { name: "重置密码", exact: true }).click();
  expect((await reset).status()).toBe(201);
  await expect(page.getByRole("alert")).toContainText("密码已重置");
  await expect(page).toHaveURL(/\/login$/);
  expect(await account.passwordMatches(nextPassword)).toBe(true);
  expect(
    (
      await page.request.post("/api/auth/refresh", {
        data: { refreshToken: oldRefresh },
      })
    ).status(),
  ).toBe(401);
  await page
    .getByRole("textbox", { name: "请输入手机号", exact: true })
    .fill(phone);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page
    .getByText("我已阅读并同意", { exact: true })
    .filter({ visible: true })
    .click();
  const badPassword = responseFor(page, "login");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  expect((await badPassword).status()).toBe(401);
  await page.getByPlaceholder("请输入密码").fill(nextPassword);
  const login = responseFor(page, "login");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  expect((await login).status()).toBe(201);
  await expect(page).not.toHaveURL(/\/login$/);
  expect(await identity(page)).toBe(account.user.id);
});

test("离开找回密码页后迟到的成功响应不把游客页面退回登录", async ({
  page,
  account,
}) => {
  await resetForm(page, account.user.phone!);
  await sendCode(page);
  const started = deferred(),
    release = deferred();
  await page.route("**/api/auth/password/reset", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    started.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await page.getByRole("button", { name: "重置密码", exact: true }).click();
    await started.promise;
    await page.getByRole("button", { name: "返回", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByText("游客浏览", { exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.clock.install();
    const received = responseFor(page, "password/reset");
    release.resolve();
    await received;
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
    await page.clock.runFor(1_100);
    await expect(page).toHaveURL(/\/$/);
    expect(await identity(page)).toBeNull();
    expect(await account.passwordMatches(nextPassword)).toBe(true);
  } finally {
    release.resolve();
  }
});

test("取消注册后迟到的结果不登录，已发出的新刷新令牌被撤销", async ({
  page,
  fresh,
}) => {
  const phone = fresh.phones[0]!;
  await registerForm(page, phone);
  await sendCode(page);
  await page
    .getByText("我已阅读并同意", { exact: true })
    .filter({ visible: true })
    .click();
  const started = deferred(),
    release = deferred();
  await page.route("**/api/auth/register", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    started.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await page.getByRole("button", { name: "注册并登录", exact: true }).click();
    await started.promise;
    await page.getByText("去登录", { exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    const revoked = responseFor(page, "logout");
    release.resolve();
    expect((await revoked).status()).toBe(201);
    expect(await identity(page)).toBeNull();
    await expect(page).toHaveURL(/\/login$/);
    const created = await fresh.readAccount(phone);
    expect(created?.refreshSessions).toHaveLength(1);
    expect(created?.refreshSessions.every((s) => s.revokedAt !== null)).toBe(
      true,
    );
  } finally {
    release.resolve();
  }
});

test("验证码发送失败可重试，发送中不可重复请求，换号码后不串用旧验证码和倒计时", async ({
  page,
  fresh,
}) => {
  const [a, b] = fresh.phones as [string, string];
  await registerForm(page, a);
  let calls = 0;
  const started = deferred(),
    release = deferred();
  await page.route("**/api/auth/otp/send", async (route) => {
    calls++;
    if (calls === 1) {
      await route.fulfill({
        status: 503,
        json: { message: "短信暂时不可用，请重试" },
      });
      return;
    }
    if (calls === 2) {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      started.resolve();
      await release.promise;
      await route.fulfill({ response });
    } else await route.continue();
  });
  try {
    await page.getByRole("button", { name: "获取验证码", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("短信暂时不可用");
    await page.getByRole("button", { name: "获取验证码", exact: true }).click();
    await started.promise;
    await expect(
      page.getByRole("button", { name: "获取验证码", exact: true }),
    ).toBeDisabled();
    await page.screenshot({
      path: "test-results/mobile-otp-sending.png",
      fullPage: true,
    });
    await page
      .getByRole("textbox", { name: "请输入手机号", exact: true })
      .fill(b);
    const received = responseFor(page, "otp/send");
    release.resolve();
    await received;
    await expect(page.getByPlaceholder("请输入验证码")).toHaveValue("");
    await expect(
      page.getByRole("button", { name: "获取验证码", exact: true }),
    ).toBeEnabled();
    await sendCode(page);
    expect(calls).toBe(3);
    await page
      .getByRole("textbox", { name: "请输入手机号", exact: true })
      .fill(a);
    await expect(page.getByPlaceholder("请输入验证码")).toHaveValue("");
    await expect(page.getByText(/\d+s 后重发/)).toBeVisible();
  } finally {
    release.resolve();
  }
});

test("验证码登录真实创建无密码账户，错误后可修正并恢复同一身份", async ({
  page,
  fresh,
}) => {
  const phone = fresh.phones[0]!;
  await page.goto("/login");
  await page.getByText("验证码登录", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "请输入手机号", exact: true })
    .fill(phone);
  const code = await sendCode(page);
  await page
    .getByText("我已阅读并同意", { exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByPlaceholder("请输入验证码")
    .fill(code === "000000" ? "111111" : "000000");
  const bad = responseFor(page, "otp/login");
  await page.getByRole("button", { name: "登录 / 注册", exact: true }).click();
  expect((await bad).status()).toBe(401);
  await expect(page.getByRole("alert")).toContainText("验证码错误或已过期");
  expect(await fresh.readUser(phone)).toBeNull();
  await page.getByPlaceholder("请输入验证码").fill(code);
  const login = responseFor(page, "otp/login");
  await page.getByRole("button", { name: "登录 / 注册", exact: true }).click();
  expect((await login).status()).toBe(201);
  await expect(page).not.toHaveURL(/\/login$/);
  const created = await fresh.readAccount(phone);
  expect(created?.passwordHash).toBeNull();
  expect(created?.wallet?.diamonds).toBe(0);
  expect(created?.membership).not.toBeNull();
  await page.goto("/profile");
  await expect(
    page.getByText(`旅人${phone.slice(-4)}`, { exact: true }),
  ).toBeVisible();
  await page.reload();
  expect(await identity(page)).toBe(created?.id);
});
