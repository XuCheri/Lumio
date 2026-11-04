import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_TEST_PASSWORD } from "../../services/api/src/testing/admin-fixture";

const site = "http://127.0.0.1:3433";
const adminSite = "http://127.0.0.1:3432";

async function assertNoHorizontalOverflow(page: Page) {
  const excess = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(
    excess,
    `页面出现 ${excess}px 横向溢出：${page.url()}`,
  ).toBeLessThanOrEqual(1);
}

test("官网发布完整旅程：草稿、审核公开、修改重审、退回原因、商家筛选与撤回", async ({
  page,
  browser,
}) => {
  // This three-session journey includes four real reviews, two publications,
  // revision checks and responsive screenshots. Keep each assertion at 15s.
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  const artistTitle = `光与水画师旅程-${suffix}`;
  const merchantTitle = `光与水商家旅程-${suffix}`;
  const adminContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const visitorContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const admin = await adminContext.newPage();
  const visitor = await visitorContext.newPage();
  const errors: string[] = [];
  for (const surface of [page, admin, visitor])
    surface.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());

  const mineCard = (title: string) =>
    page.locator("article.mine-card").filter({ hasText: title });
  async function review(
    title: string,
    decision: "approve" | "reject",
    reason = "",
  ) {
    await admin.goto(`${adminSite}/website-publications`);
    await admin.getByLabel("搜索官网信息").fill(title);
    await admin.getByLabel("搜索官网信息").press("Enter");
    await admin
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: "查看信息" })
      .click();
    const dialog = admin.getByRole("dialog");
    await expect(dialog).toContainText(title);
    if (reason) await dialog.getByLabel("官网审核意见").fill(reason);
    await dialog
      .getByRole("button", {
        name: decision === "approve" ? "通过并公开" : "退回修改",
        exact: true,
      })
      .click();
    await expect(dialog.getByRole("status")).toContainText(
      decision === "approve" ? "信息已公开展示" : "已退回",
    );
  }
  async function newInformation(kind: "artist" | "merchant", title: string) {
    await expect(page.locator("#mine-list")).toHaveAttribute(
      "aria-busy",
      "false",
    );
    await page
      .getByRole("button", { name: "新建介绍 ＋", exact: true })
      .click();
    await expect(page.locator("#editor-panel")).toBeVisible();
    await page.locator("#publication-kind").selectOption(kind);
    await page
      .locator("#publication-name")
      .fill(kind === "artist" ? `测试画师-${suffix}` : `测试工作室-${suffix}`);
    await page.locator("#publication-title").fill(title);
    await page
      .locator("#publication-summary")
      .fill("浏览器自动化测试内容，验证公开信息发布与平台审核的实际流程。");
    await page
      .locator("#publication-body")
      .fill(
        "原创插画与水印合作介绍。\n所有测试信息仅用于本地专用测试库，结束后清理。",
      );
    await page.locator("#publication-city").fill("河北衡水");
    await page
      .locator("#publication-contact")
      .fill("工作联系说明：仅为本地测试。");
    await page.locator("#publication-consent").check();
  }
  async function saveDraft() {
    const written = page.waitForResponse(
      (response) =>
        /\/api\/website\/me\/publications(?:\/[a-f0-9-]+)?$/.test(
          response.url(),
        ) && ["POST", "PATCH"].includes(response.request().method()),
    );
    await page.getByRole("button", { name: "保存草稿", exact: true }).click();
    const response = await written;
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  }
  async function submitSaved(title: string) {
    const submitted = page.waitForResponse(
      (response) =>
        response.url().endsWith("/submit") &&
        response.request().method() === "POST",
    );
    await mineCard(title)
      .getByRole("button", { name: "提交审核", exact: true })
      .click();
    expect((await submitted).status()).toBe(200);
    await expect(mineCard(title)).toContainText("待审核");
  }
  async function submitEdited(title: string) {
    await page.locator("#publication-consent").check();
    const submitted = page.waitForResponse(
      (response) =>
        response.url().endsWith("/submit") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "保存并提交审核 ↗", exact: true })
      .click();
    expect((await submitted).status()).toBe(200);
    await expect(mineCard(title)).toContainText("待审核");
  }

  try {
    await page.goto(`${site}/studio.html`);
    await expect(page.locator("#auth-panel")).toBeVisible();
    await expect(page.locator("#workspace-panel")).toBeHidden();
    await page.getByLabel("手机号", { exact: true }).fill("13990001111");
    await page.getByLabel("密码", { exact: true }).fill(ADMIN_TEST_PASSWORD);
    await page.locator("#auth-consent").check();
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "我的发布", exact: true }),
    ).toBeVisible();
    await newInformation("artist", artistTitle);
    // Hold the real HTTP request, without replacing its response, to verify
    // edits cannot be silently lost while a save is still in flight.
    let releaseSave!: () => void;
    let observeSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const saveObserved = new Promise<void>((resolve) => {
      observeSave = resolve;
    });
    await page.route("**/api/website/me/publications", async (route) => {
      if (route.request().method() === "POST") {
        observeSave();
        await saveGate;
      }
      await route.continue();
    });
    let artist;
    try {
      const pendingSave = saveDraft();
      await saveObserved;
      await expect(page.locator("#publication-title")).toBeDisabled();
      await expect(page.locator("#publication-body")).toBeDisabled();
      await expect(
        page.getByRole("button", { name: "保存草稿", exact: true }),
      ).toBeDisabled();
      releaseSave();
      artist = await pendingSave;
    } finally {
      releaseSave();
      await page.unroute("**/api/website/me/publications");
    }
    await expect(mineCard(artistTitle)).toContainText("草稿");
    expect(
      (
        await visitorContext.request.get(
          `${site}/api/website/publications/${artist.id}`,
        )
      ).status(),
    ).toBe(404);
    await submitSaved(artistTitle);

    await admin.goto(`${adminSite}/login`);
    await admin
      .getByLabel("账号", { exact: true })
      .fill(`${process.env.LUMIO_WEBSITE_E2E_RUN_ID}-owner`);
    await admin.getByLabel("密码", { exact: true }).fill(ADMIN_TEST_PASSWORD);
    await admin.getByRole("button", { name: "登录", exact: true }).click();
    await expect(
      admin.getByRole("heading", { name: "数据看板" }),
    ).toBeVisible();
    await review(artistTitle, "approve");

    await visitor.goto(
      `${site}/directory.html?q=${encodeURIComponent(artistTitle)}`,
    );
    await expect(visitor.locator("article.publication-card")).toHaveCount(1);
    await visitor.getByRole("link", { name: artistTitle, exact: true }).click();
    await expect(
      visitor.getByRole("heading", { name: artistTitle, exact: true }),
    ).toBeVisible();
    await expect(visitor.locator("#publication-detail")).toContainText(
      "工作联系说明：仅为本地测试。",
    );
    await assertNoHorizontalOverflow(visitor);
    await visitor.screenshot({
      path: "test-results/website/published-desktop.png",
      fullPage: true,
    });

    // A saved change immediately removes the previous approved content from public access.
    await page.reload();
    await expect(mineCard(artistTitle)).toContainText("已发布");
    await mineCard(artistTitle)
      .getByRole("button", { name: "编辑", exact: true })
      .click();
    await page
      .locator("#publication-body")
      .fill("修改后的合作介绍，需要再次审核。 ");
    await page.locator("#publication-consent").check();
    await saveDraft();
    await expect(mineCard(artistTitle)).toContainText("草稿");
    expect(
      (
        await visitorContext.request.get(
          `${site}/api/website/publications/${artist.id}`,
        )
      ).status(),
    ).toBe(404);
    await visitor.reload();
    await expect(
      visitor.getByRole("heading", { name: "这份介绍暂未公开" }),
    ).toBeVisible();
    await submitSaved(artistTitle);
    await review(artistTitle, "reject", "请补充合作范围与版权说明");
    await page.reload();
    await expect(mineCard(artistTitle)).toContainText("已退回");
    await expect(mineCard(artistTitle)).toContainText(
      "请补充合作范围与版权说明",
    );
    await mineCard(artistTitle)
      .getByRole("button", { name: "编辑", exact: true })
      .click();
    await page
      .locator("#publication-body")
      .fill("接受原创插画合作，作品版权与授权范围按双方约定。");
    await submitEdited(artistTitle);
    await review(artistTitle, "approve");

    await page.reload();
    await newInformation("merchant", merchantTitle);
    const merchant = await saveDraft();
    await submitSaved(merchantTitle);
    await review(merchantTitle, "approve");
    await visitor.goto(
      `${site}/directory.html?q=${encodeURIComponent(suffix)}&kind=merchant`,
    );
    await expect(visitor.locator("article.publication-card")).toHaveCount(1);
    await expect(visitor.locator("article.publication-card")).toContainText(
      merchantTitle,
    );
    await visitor
      .getByLabel("信息类别", { exact: true })
      .selectOption("artist");
    await visitor.getByRole("button", { name: "搜索", exact: true }).click();
    await expect(visitor.locator("article.publication-card")).toHaveCount(1);
    await expect(visitor.locator("article.publication-card")).toContainText(
      artistTitle,
    );
    await visitor.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(visitor);
    await visitor.screenshot({
      path: "test-results/website/directory-mobile.png",
      fullPage: true,
    });
    await visitor.getByRole("link", { name: artistTitle, exact: true }).click();
    await expect(
      visitor.getByRole("heading", { name: artistTitle }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(visitor);

    await page.reload();
    for (const [title, id] of [
      [artistTitle, artist.id],
      [merchantTitle, merchant.id],
    ]) {
      const withdrawal = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/${id}/withdraw`) &&
          response.request().method() === "POST",
      );
      await mineCard(title)
        .getByRole("button", { name: "撤回", exact: true })
        .click();
      expect((await withdrawal).status()).toBe(200);
      await expect(mineCard(title)).toContainText("已撤回");
      expect(
        (
          await visitorContext.request.get(
            `${site}/api/website/publications/${id}`,
          )
        ).status(),
      ).toBe(404);
    }
    await visitor.goto(
      `${site}/directory.html?q=${encodeURIComponent(suffix)}`,
    );
    await expect(visitor.locator("article.publication-card")).toHaveCount(0);
    await expect(
      visitor.getByRole("heading", { name: "还没有找到相关介绍" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await expect(page.locator("#auth-panel")).toBeVisible();
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("lumio.website.session"),
      ),
    ).toBeNull();
    expect(errors).toEqual([]);
  } finally {
    await adminContext.close();
    await visitorContext.close();
  }
});

test("官网公开页面：未登录提示、未知信息、键盘入口与窄屏布局", async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${site}/studio.html`);
  await expect(page.locator("#auth-panel")).toBeVisible();
  await expect(page.locator("#workspace-panel")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeVisible();
  const noJs = await browser.newContext({ javaScriptEnabled: false });
  try {
    const fallback = await noJs.newPage();
    await fallback.goto(`${site}/studio.html`);
    await expect(fallback.locator("#auth-form")).toHaveAttribute(
      "method",
      "post",
    );
    await expect(fallback.locator("#publication-form")).toHaveAttribute(
      "method",
      "post",
    );
    await expect(fallback.getByLabel("手机号", { exact: true })).toBeDisabled();
    await expect(fallback.getByLabel("密码", { exact: true })).toBeDisabled();
    await expect(
      fallback.getByRole("button", { name: "登录", exact: true }),
    ).toBeDisabled();
    await expect(fallback.locator("noscript p")).toBeVisible();
    await expect(fallback.locator("noscript p")).toContainText(
      "启用 JavaScript",
    );
  } finally {
    await noJs.close();
  }
  expect(
    (await page.request.get(`${site}/api/website/me/publications`)).status(),
  ).toBe(401);
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalOverflow(page);
  await page.screenshot({
    path: "test-results/website/studio-mobile.png",
    fullPage: true,
  });

  const unknownId = randomUUID();
  const failedDetail = page.waitForResponse((response) =>
    response.url().endsWith(`/api/website/publications/${unknownId}`),
  );
  await page.goto(`${site}/publication.html?id=${unknownId}`);
  expect((await failedDetail).status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "这份介绍暂未公开" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "返回公开目录", exact: true }),
  ).toBeVisible();

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${site}/`);
    await assertNoHorizontalOverflow(page);
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "跳至主要内容", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  }
  await page.screenshot({
    path: "test-results/website/home-desktop.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("官网过期会话：真实刷新失败后清除凭据并返回登录", async ({ page }) => {
  await page.goto(`${site}/studio.html`);
  await page.evaluate(() => {
    sessionStorage.setItem(
      "lumio.website.session",
      JSON.stringify({
        accessToken: "expired-test-token",
        refreshToken: "invalid-test-refresh-token",
      }),
    );
  });
  const failedRefresh = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/refresh") &&
      response.request().method() === "POST",
  );
  await page.reload();
  expect((await failedRefresh).status()).toBe(401);
  await expect(page.locator("#auth-panel")).toBeVisible();
  await expect(page.locator("#workspace-panel")).toBeHidden();
  await expect(page.locator("#studio-message")).toContainText("登录已失效");
  expect(
    await page.evaluate(() => sessionStorage.getItem("lumio.website.session")),
  ).toBeNull();
});
