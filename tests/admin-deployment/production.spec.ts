import { expect, test } from "@playwright/test";

test("生产镜像真实登录、Secure Cookie、写入刷新和退出保护", async ({
  page,
  context,
}) => {
  await page.goto("/merchants");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("账号", { exact: true }).fill("image-test-owner");
  await page.getByLabel("密码", { exact: true }).fill("ImageTestPassword2026!");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();
  const cookie = (
    await context.cookies("http://localhost:3442/api/admin")
  ).find((entry) => entry.name === "lumio_admin_session");
  expect(cookie).toMatchObject({
    secure: true,
    httpOnly: true,
    sameSite: "Strict",
    path: "/api/admin",
  });
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    "lumio_admin_session",
  );
  const badOrigin = await context.request.post("/api/admin/auth/logout", {
    headers: { origin: "https://untrusted.example" },
  });
  expect(badOrigin.status()).toBe(403);
  await page.getByRole("menuitem", { name: "商家资料" }).click();
  await page.getByRole("button", { name: "新建商家", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("商家名称", { exact: true }).fill("生产镜像测试商家");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("row").filter({ hasText: "生产镜像测试商家" }),
  ).toHaveCount(1);
  await page.screenshot({
    path: "test-results/admin-production.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.request.get("/api/admin/auth/me")).status()).toBe(401);
  await page.goto("/merchants");
  await expect(page).toHaveURL(/\/login$/);
});
