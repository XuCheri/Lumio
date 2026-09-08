import { expect, test as base, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

const test = base.extend<{
  account: Awaited<ReturnType<typeof createProfileFixture>>;
}>({
  account: async ({}, use) => {
    await reservePasswordLogins(1);
    const account = await createProfileFixture();
    try {
      await use(account);
    } finally {
      await account.cleanup();
    }
  },
});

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
  ).toHaveValue(account.user.nickname);
}

test("游客直接打开编辑资料会进入登录页", async ({ page }) => {
  await page.goto("/profile/edit");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toHaveCount(0);
});

test("修改昵称保存到数据库，个人中心和刷新后的编辑页一致", async ({
  page,
  account,
}) => {
  await login(page, account);
  await page
    .getByRole("textbox", { name: "昵称", exact: true })
    .fill("  海盐旅人  ");
  await page
    .getByRole("textbox", { name: "个性签名", exact: true })
    .fill("这是一条本地签名");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.url().endsWith("/api/auth/me"),
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await saved).status()).toBe(200);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText("海盐旅人", { exact: true })).toBeVisible();
  expect((await account.readUser()).nickname).toBe("海盐旅人");
  await page.reload();
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "昵称", exact: true }),
  ).toHaveValue("海盐旅人");
  await expect(
    page.getByRole("textbox", { name: "个性签名", exact: true }),
  ).toHaveValue("这是一条本地签名");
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
