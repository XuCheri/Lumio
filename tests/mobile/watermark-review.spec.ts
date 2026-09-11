import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

test("创作者审核：提交响应丢失重试、固定版本详情、撤回与切号隔离", async ({
  page,
}) => {
  await reservePasswordLogins(3);
  const a = await createProfileFixture("提审作者A"),
    b = await createProfileFixture("提审作者B");
  const title = `作者提审-${randomUUID().slice(0, 7)}`;
  async function login(account: typeof a, navigate = true) {
    if (navigate) await page.goto("/login");
    await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
    await page.getByPlaceholder("请输入密码").fill(account.password);
    await page.getByText("我已阅读并同意", { exact: true }).click();
    await page.getByText("登录", { exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
  }
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("/watermark/reviews");
    await expect(page).toHaveURL(/\/login$/);
    await login(a, false);
    await expect(page).toHaveURL(/\/watermark\/reviews$/);
    await page.goto("/watermark");
    await page.getByText("文字水印", { exact: true }).click();
    await page.getByPlaceholder("输入文字").fill("创作者的固定版本签名");
    await page
      .getByText("存流程", { exact: true })
      .and(page.locator(":visible"))
      .click();
    await page.getByPlaceholder("流程名称（如：斜纹平铺·防盗款）").fill(title);
    await page.getByRole("button", { name: "保存流程", exact: true }).click();
    await expect(
      page.getByText("已保存到云端 · 第 1 版", { exact: true }),
    ).toBeVisible();
    await page.goto("/watermark");
    await page.getByRole("button", { name: `提交「${title}」审核` }).click();
    const submitUrl = page.url();
    await page.goto("/profile");
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await page.goto(submitUrl);
    await expect(page).toHaveURL(/\/login$/);
    await login(a, false);
    await expect(page).toHaveURL(submitUrl);
    await page.getByRole("button", { name: "确认提交审核" }).click();
    await expect(page.getByRole("alert")).toContainText("流程说明");
    await page
      .getByRole("textbox", { name: "流程说明" })
      .fill("本人创作的签名，适用于头像和横竖图片。");
    const path = "**/api/me/watermark/reviews";
    let submitted: { id: string; draftId: string } | null = null;
    await page.route(path, async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      submitted = await response.json();
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：提交响应丢失" }),
      });
    });
    await page.getByRole("button", { name: "确认提交审核" }).click();
    await expect(page.getByRole("alert")).toContainText("提交响应丢失");
    await expect(page.getByRole("textbox", { name: "流程说明" })).toHaveValue(
      "本人创作的签名，适用于头像和横竖图片。",
    );
    await page.unroute(path);
    const listing = page.waitForResponse(response => response.url().includes("/api/me/watermark/reviews?") && response.request().method() === "GET");
    await page.getByRole("button", { name: "确认提交审核" }).click();
    await expect(page).toHaveURL(/\/watermark\/reviews$/);
    expect((await (await listing).json()).total).toBe(1);
    await expect(page.getByText(title, { exact: true }).and(page.locator(":visible"))).toHaveCount(1);
    await expect(
      page.getByText("第 1 版 · 审核中", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: `查看「${title}」提交详情` })
      .click();
    await expect(page.getByText(/创作者的固定版本签名/)).toBeVisible();
    await page.screenshot({
      path: "test-results/mobile-watermark-review.png",
      fullPage: true,
    });
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: `撤回「${title}」` }).click();
    await expect(
      page.getByText("第 1 版 · 已撤回", { exact: true }),
    ).toBeVisible();
    await page.goto("/profile");
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await login(b);
    await page.goto("/watermark/reviews");
    await expect(
      page.getByText("还没有对应的审核记录", { exact: true }),
    ).toBeVisible();
    await page.goto(`/watermark/submit?draftId=${submitted!.draftId}`);
    await expect(page.getByRole("alert")).toContainText("流程不存在");
    expect(errors).toEqual([]);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});
