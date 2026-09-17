import { randomUUID } from "node:crypto";
import type { GachaPool } from "@lumio/shared";
import { expect, test } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { createPoolPublishingFixture } from "../../services/api/src/testing/pool-publishing-fixture";
import { reserveAuthRequests } from "./login-pacing";

test("后台发布的真实图片奖池在 App 展示、抽取并生成持久权益", async ({
  page,
}) => {
  await reserveAuthRequests(1, 0, 1);
  const account = await createProfileFixture("发布链路买家", 100);
  const apiBase = "http://127.0.0.1:3411/api";
  const origin = "http://127.0.0.1:3412";
  let cookie = "";
  const request = (path: string, init: RequestInit = {}) =>
    fetch(apiBase + path, { ...init, headers: { cookie, ...init.headers } });
  const json = (body: object) => ({
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  try {
    const login = await request(
      "/admin/auth/login",
      json({
        username: `${process.env.LUMIO_E2E_RUN_ID}-owner`,
        password: "LumioAdminTest2026!",
      }),
    );
    expect(login.status).toBe(200);
    cookie = login.headers.get("set-cookie")!.split(";")[0]!;
    const fixture = await createPoolPublishingFixture(request, origin);
    const published = await request(
      `/admin/pool-drafts/${fixture.id}/publish`,
      json({ requestId: randomUUID(), draftRevision: 1, poolRevision: 0 }),
    );
    expect(published.status).toBe(201);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/login");
    await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
    await page.getByPlaceholder("请输入密码").fill(account.password);
    await page.getByText("我已阅读并同意", { exact: true }).click();
    await page.getByText("登录", { exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto(`/pool/${fixture.id}`);
    await expect(page.getByText(fixture.title, { exact: true })).toBeVisible();
    await expect(
      page.getByText(`参与画师：${fixture.title}画师1、${fixture.title}画师2`, {
        exact: true,
      }),
    ).toBeVisible();
    const preview = page.locator('img[src*="/api/catalog/items/"]').first();
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await expect(
      page.getByText("秀图福利 · 领福利图与赠钻", { exact: true }),
    ).toHaveCount(0);
    await page.reload();
    await expect(page.getByText(fixture.title, { exact: true })).toBeVisible();
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/gacha/draw") && r.request().method() === "POST",
    );
    await page.getByText("扭一次", { exact: true }).click();
    const receipt = await response;
    expect(receipt.status()).toBe(201);
    const data = await receipt.json();
    expect(data.draw.chargedDiamonds).toBe(12);
    expect(data.wallet.diamonds).toBe(88);
    await expect(page).toHaveURL(new RegExp(`/draw/${fixture.id}$`));
    await expect(
      page
        .getByText(`${fixture.title}作品`, { exact: true })
        .and(page.locator(":visible")),
    ).toBeVisible({ timeout: 20000 });
    await page.screenshot({
      path: "test-results/mobile-pool-publishing.png",
      fullPage: true,
    });
    await page.getByText("收下", { exact: true }).click();
    await page.goto("/backpack");
    await expect(
      page.getByText(`${fixture.title}作品`, { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText(`${fixture.title}作品`, { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('img[src*="/api/catalog/items/"]').first(),
    ).toBeVisible();
    await page.goto(`/pool/${fixture.id}`);
    await page.reload();
    const pool = (await (
      await request(`/catalog/pools/${fixture.id}`)
    ).json()) as GachaPool;
    expect(pool.currentVersion.items[0].remainingStock).toBe(19);
    expect(errors).toEqual([]);
  } finally {
    await account.cleanup();
  }
});
