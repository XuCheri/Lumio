import { expect, test as base, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

const test = base.extend<{
  account: Awaited<ReturnType<typeof createProfileFixture>>;
}>({
  account: async ({}, use) => {
    await reservePasswordLogins(2);
    const account = await createProfileFixture();
    try {
      await use(account);
    } finally {
      await account.cleanup();
    }
  },
});
test.setTimeout(90_000);

async function login(
  page: Page,
  account: Awaited<ReturnType<typeof createProfileFixture>>,
) {
  await page.goto("/login");
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByText("登录", { exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto("/profile");
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "昵称", exact: true }),
  ).toHaveValue((await account.readUser()).nickname);
}

test("游客直接打开编辑资料会进入登录页", async ({ page }) => {
  await page.goto("/profile/edit");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toHaveCount(0);
});

test("昵称签名同步到云端及另一浏览器，本机旧草稿不会自动覆盖", async ({
  page,
  account,
  browser,
}) => {
  await login(page, account);
  await page.evaluate(
    ({ userId }) => {
      localStorage.setItem(
        "lumio-profile-drafts",
        JSON.stringify({
          state: { bios: { [userId]: "设备旧签名" } },
          version: 0,
        }),
      );
    },
    { userId: account.user.id },
  );
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "个性签名", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "导入本机签名草稿", exact: true }),
  ).toBeVisible();
  expect((await account.readUser()).bio).toBeNull();
  await page
    .getByRole("button", { name: "导入本机签名草稿", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "个性签名", exact: true }),
  ).toHaveValue("设备旧签名");
  expect((await account.readUser()).bio).toBeNull();
  await page
    .getByRole("textbox", { name: "昵称", exact: true })
    .fill("  海盐旅人  ");
  await page
    .getByRole("textbox", { name: "个性签名", exact: true })
    .fill("  这是一条云端签名  ");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.url().endsWith("/api/auth/me"),
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await saved).status()).toBe(200);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText("海盐旅人", { exact: true })).toBeVisible();
  expect((await account.readUser()).nickname).toBe("海盐旅人");
  expect((await account.readUser()).bio).toBe("这是一条云端签名");
  await expect(
    page.getByText("这是一条云端签名", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "昵称", exact: true }),
  ).toHaveValue("海盐旅人");
  await expect(
    page.getByRole("textbox", { name: "个性签名", exact: true }),
  ).toHaveValue("这是一条云端签名");
  expect(
    await page.evaluate(() => localStorage.getItem("lumio-profile-drafts")),
  ).toContain("设备旧签名");
  const second = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  try {
    const otherPage = await second.newPage();
    await login(otherPage, account);
    await expect(
      otherPage.getByRole("textbox", { name: "个性签名", exact: true }),
    ).toHaveValue("这是一条云端签名");
    await expect(
      otherPage.getByRole("button", { name: "导入本机签名草稿", exact: true }),
    ).toHaveCount(0);
    await otherPage
      .getByRole("textbox", { name: "个性签名", exact: true })
      .fill("  ");
    await otherPage.getByRole("button", { name: "保存", exact: true }).click();
    await expect(otherPage).toHaveURL(/\/profile$/);
    expect((await account.readUser()).bio).toBeNull();
    await page.reload();
    await expect(
      page.getByRole("textbox", { name: "个性签名", exact: true }),
    ).toHaveValue("");
    expect(
      await page.evaluate(() => localStorage.getItem("lumio-profile-drafts")),
    ).toContain("设备旧签名");
  } finally {
    await second.close();
  }
  await page.screenshot({
    path: "test-results/profile-edit.png",
    fullPage: true,
  });
});

test("空昵称与网络失败有可见提示，保留草稿且可再次保存", async ({
  page,
  account,
}) => {
  await login(page, account);
  const nickname = page.getByRole("textbox", { name: "昵称", exact: true });
  await nickname.fill("   ");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("请填写昵称");
  expect((await account.readUser()).nickname).toBe(account.user.nickname);
  await nickname.fill("重试后的昵称");
  // 仅失败分支注入断网；成功保存仍请求真实 API 和 PostgreSQL。
  await page.route("**/api/auth/me", async (route) => {
    if (route.request().method() === "PATCH") await route.abort("failed");
    else await route.continue();
  });
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("网络连接失败，请稍后重试");
  await expect(nickname).toHaveValue("重试后的昵称");
  expect((await account.readUser()).nickname).toBe(account.user.nickname);
  await page.unroute("**/api/auth/me");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  expect((await account.readUser()).nickname).toBe("重试后的昵称");
});

test("离开保存中的表单再保存，较早的迟到响应不能覆盖新资料", async ({
  page,
  account,
}) => {
  await login(page, account);
  let releaseFirst!: () => void;
  const release = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let firstStored!: () => void;
  const stored = new Promise<void>((resolve) => {
    firstStored = resolve;
  });
  const firstName = "第一次保存的昵称";
  const latestName = "后来保存的新昵称";
  await page.route("**/api/auth/me", async (route) => {
    const request = route.request();
    if (
      request.method() !== "PATCH" ||
      request.postDataJSON().nickname !== firstName
    ) {
      await route.continue();
      return;
    }
    // Only delay delivery: both writes still use the real API and database.
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    firstStored();
    await release;
    await route.fulfill({ response });
  });
  try {
    await page
      .getByRole("textbox", { name: "昵称", exact: true })
      .fill(firstName);
    await page
      .getByRole("textbox", { name: "个性签名", exact: true })
      .fill("第一次签名");
    const firstResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().endsWith("/api/auth/me") &&
        response.request().postDataJSON().nickname === firstName,
    );
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await stored;
    expect((await account.readUser()).nickname).toBe(firstName);
    await page
      .getByRole("button", { name: "返回个人中心", exact: true })
      .click();
    await page.getByRole("button", { name: "编辑资料", exact: true }).click();
    await page
      .getByRole("textbox", { name: "昵称", exact: true })
      .fill(latestName);
    await page
      .getByRole("textbox", { name: "个性签名", exact: true })
      .fill("最新的云端签名");
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByText(latestName, { exact: true })).toBeVisible();
    releaseFirst();
    expect((await firstResponse).status()).toBe(200);
    await (await firstResponse).finished();
    await page.getByRole("button", { name: "编辑资料", exact: true }).click();
    await expect(
      page.getByRole("textbox", { name: "昵称", exact: true }),
    ).toHaveValue(latestName);
    await expect(
      page.getByRole("textbox", { name: "个性签名", exact: true }),
    ).toHaveValue("最新的云端签名");
    const actual = await account.readUser();
    expect(actual.nickname).toBe(latestName);
    expect(actual.bio).toBe("最新的云端签名");
    await page.reload();
    await expect(
      page.getByRole("textbox", { name: "昵称", exact: true }),
    ).toHaveValue(latestName);
  } finally {
    releaseFirst();
    await page.unrouteAll({ behavior: "wait" });
  }
});
