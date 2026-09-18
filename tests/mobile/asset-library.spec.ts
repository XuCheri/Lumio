import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { requireTestDatabaseUrl } from "../../services/api/src/testing/postgres";
import { createAssetLibraryFixture } from "../../services/api/src/testing/asset-library-fixture";
import {
  AssetLibraryPage,
  AssetLibraryDetail,
  EntitlementLibraryPage,
  DrawLibraryPage,
} from "../../packages/shared/src/asset-library-contract";
import { reserveAuthRequests } from "./login-pacing";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const { PrismaClient } = requireApi(
  "@prisma/client",
) as typeof import("../../services/api/node_modules/@prisma/client");
type Account = Awaited<ReturnType<typeof createProfileFixture>>;
const database = () =>
  new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
const row = (page: Page, testId: string) =>
  page.getByTestId(testId).filter({ visible: true });
const rows = (page: Page, kind: "asset" | "entitlement" | "draw") =>
  page
    .locator(`[data-testid^="${kind}-"]:visible`)
    .filter({ has: page.getByRole("heading") });

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function submitLogin(page: Page, account: Account) {
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

async function login(page: Page, account: Account) {
  await page.goto("/login");
  await submitLogin(page, account);
}

async function libraryFixture(
  itemCount = 21,
  repeatCopies = 21,
  permissionScenarios = false,
) {
  const prisma = database(),
    accounts: Account[] = [];
  let library:
    | Awaited<ReturnType<typeof createAssetLibraryFixture>>
    | undefined;
  const cleanup = async () => {
    const errors: unknown[] = [];
    try {
      await library?.cleanup();
    } catch (error) {
      errors.push(error);
    }
    for (const account of accounts.reverse()) {
      try {
        await account.cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    await prisma.$disconnect();
    if (errors.length)
      throw new AggregateError(errors, "Asset library fixture cleanup failed");
  };
  try {
    accounts.push(await createProfileFixture("作品档案甲", 2000));
    accounts.push(await createProfileFixture("作品档案乙"));
    const a = accounts[0]!,
      b = accounts[1]!;
    const api = "http://127.0.0.1:3411/api",
      origin = "http://127.0.0.1:3412";
    const ownerLogin = await fetch(`${api}/admin/auth/login`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        username: `${process.env.LUMIO_E2E_RUN_ID}-owner`,
        password: "LumioAdminTest2026!",
      }),
    });
    expect(ownerLogin.status).toBe(200);
    const cookie = ownerLogin.headers.get("set-cookie")!.split(";")[0]!;
    const ownerRequest = (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("cookie", cookie);
      return fetch(api + path, { ...init, headers });
    };
    const userLogin = await fetch(`${api}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: a.user.phone, password: a.password }),
    });
    expect(userLogin.status).toBe(201);
    const { accessToken } = await userLogin.json();
    expect(typeof accessToken).toBe("string");
    const userRequest = (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("authorization", `Bearer ${accessToken}`);
      return fetch(api + path, { ...init, headers });
    };
    library = await createAssetLibraryFixture(prisma, {
      userId: a.user.id,
      ownerRequest,
      userRequest,
      origin,
      itemCount,
      repeatCopies,
      permissionScenarios,
    });
    const read = async (path: string) => {
      const response = await userRequest(path);
      expect(response.status).toBe(200);
      return response.json();
    };
    return {
      prisma,
      a,
      b,
      library,
      read,
      cleanup,
      snapshot: () => snapshot(prisma, [a.user.id, b.user.id]),
    };
  } catch (error) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Asset library fixture setup failed",
      );
    }
    throw error;
  }
}

async function snapshot(
  prisma: InstanceType<typeof PrismaClient>,
  userIds: string[],
) {
  const where = { userId: { in: userIds } },
    orderBy = { id: "asc" as const };
  return {
    wallets: await prisma.wallet.findMany({
      where,
      orderBy: { userId: "asc" },
    }),
    ledger: await prisma.ledgerEntry.findMany({ where, orderBy }),
    owned: await prisma.owned.findMany({ where, orderBy }),
    entitlements: await prisma.entitlement.findMany({ where, orderBy }),
    draws: await prisma.gachaDraw.findMany({
      where,
      orderBy,
      include: { results: { orderBy: { position: "asc" } } },
    }),
    progress: await prisma.userPoolProgress.findMany({ where, orderBy }),
    orders: await prisma.order.findMany({
      where,
      orderBy,
      include: { payment: true },
    }),
  };
}

async function decodedPreview(
  page: Page,
  card: Locator,
  expectedSha256: string,
) {
  const image = card.getByRole("img");
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((node) => {
        const image = node as HTMLImageElement;
        return (
          image.complete && image.naturalWidth > 0 && image.naturalHeight > 0
        );
      }),
    )
    .toBe(true);
  await image.evaluate((node) => (node as HTMLImageElement).decode());
  await expect(image).toHaveCSS("opacity", "1");
  const source = await image.evaluate(
    (node) => (node as HTMLImageElement).currentSrc,
  );
  const response = await page.request.get(source);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/webp");
  expect(
    createHash("sha256")
      .update(new Uint8Array(await response.body()))
      .digest("hex"),
  ).toBe(expectedSha256);
}

test.setTimeout(180_000);

test("作品档案：游客回跳、真实水印、历史多画师署名、全账号统计筛选和逐次权益", async ({
  page,
}) => {
  await reserveAuthRequests(2, 0, 1);
  const fixture = await libraryFixture(21, 21, true);
  const { library } = fixture;
  try {
    const before = await fixture.snapshot();
    const all = AssetLibraryPage.parse(
      await fixture.read("/me/asset-library?limit=100"),
    );
    const primary = AssetLibraryDetail.parse(
      await fixture.read(
        `/me/asset-library/${library.primaryAssetId}?limit=100`,
      ),
    );
    expect(all.stats).toEqual(library.expectedStats);
    expect(all.total).toBeGreaterThan(20);
    expect(primary.entitlements.total).toBe(21);
    await page.goto(`/asset-detail?id=${library.primaryAssetId}`);
    await expect(page).toHaveURL(/\/login$/);
    await submitLogin(page, fixture.a);
    await expect(page).toHaveURL(
      new RegExp(`/asset-detail\\?id=${library.primaryAssetId}$`),
    );
    await expect(row(page, `asset-${library.primaryAssetId}`)).toContainText(
      "已获得 21 份",
    );
    await expect(rows(page, "entitlement")).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多获得记录", exact: true })
      .click();
    await expect(rows(page, "entitlement")).toHaveCount(21);
    expect(
      await rows(page, "entitlement").evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-testid")),
      ),
    ).toEqual(
      primary.entitlements.items.map((value) => `entitlement-${value.id}`),
    );
    const chosen = primary.entitlements.items[0]!;
    await row(page, `entitlement-${chosen.id}`)
      .getByRole("button", { name: `查看权益：${chosen.title}`, exact: true })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/entitlement-detail\\?id=${chosen.id}$`),
    );
    await expect(row(page, `entitlement-${chosen.id}`)).toContainText(
      `记录编号：${chosen.traceId}`,
    );
    await expect(row(page, `entitlement-${chosen.id}`)).toContainText(
      "个人非商业使用",
    );
    expect(chosen.source).not.toBeNull();
    await page
      .getByRole("button", { name: "查看取得记录", exact: true })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/draw-detail\\?id=${chosen.source!.drawId}$`),
    );
    await expect(row(page, `draw-${chosen.source!.drawId}`)).toContainText(
      chosen.title,
    );

    await page.goto("/backpack");
    await expect(rows(page, "asset")).toHaveCount(20);
    const stats = row(page, "library-stats");
    await expect(stats).toContainText(
      `已收集 ${all.stats.uniqueItems} 款 · 共获得 ${all.stats.totalCopies} 份`,
    );
    await expect(stats).toContainText(
      `重复获得 ${all.stats.duplicateCopies} 份 · 权益记录 ${all.stats.entitlementCount} 条`,
    );
    await expect(stats).toContainText(`抽取记录 ${all.stats.drawCount} 次`);
    await page
      .getByRole("button", { name: "加载更多作品", exact: true })
      .click();
    await expect(rows(page, "asset")).toHaveCount(all.total);
    expect(
      await rows(page, "asset").evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-testid")),
      ),
    ).toEqual(all.items.map((value) => `asset-${value.id}`));

    const old = all.items.find(
      (item) => item.id === library.historicalAssetId,
    )!;
    expect(old.pool.version).toBe(1);
    expect(old.pool.title).toBe(library.historical.poolTitle);
    expect(old.pool.merchant?.displayName).toBe(
      library.historical.merchantName,
    );
    expect(old.item.artists.map((artist) => artist.displayName)).toEqual(
      library.historical.artistNames,
    );
    const oldCard = row(page, `asset-${old.id}`);
    await expect(oldCard).toContainText(
      `商家：${library.historical.merchantName}`,
    );
    await expect(oldCard).toContainText(
      `画师：${library.historical.artistNames.join("、")}`,
    );
    await expect(oldCard).toContainText(
      `来源奖池：${library.historical.poolTitle} · 第 1 版`,
    );
    await expect(oldCard).not.toContainText(library.current.merchantName);
    const preview = library.previews.find(
      (value) => value.itemId === old.itemId,
    )!;
    expect(old.item.previewUrl).toBe(preview.url);
    await decodedPreview(page, oldCard, preview.sha256);
    await oldCard.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "test-results/mobile-library-historical-preview.png",
    });

    const rarity =
      all.items.find((item) => item.item.rarity === "rare")?.item.rarity ??
      "normal";
    const rarityName = rarity === "rare" ? "稀有" : "常规";
    await page
      .getByRole("button", { name: `稀有度：${rarityName}`, exact: true })
      .click();
    await expect(rows(page, "asset")).toHaveCount(
      all.items.filter((item) => item.item.rarity === rarity).length,
    );
    await expect(stats).toContainText(
      `重复获得 ${all.stats.duplicateCopies} 份`,
    );
    await page.getByRole("button", { name: "清除筛选", exact: true }).click();
    await page
      .getByRole("button", {
        name: `题材：${library.historical.themes[0]}`,
        exact: true,
      })
      .click();
    const historicalTheme = all.items.filter((item) =>
      item.pool.themes.includes(library.historical.themes[0]!),
    );
    await expect(
      page.getByText(
        `符合筛选 ${historicalTheme.length} 款 · 已显示 ${Math.min(historicalTheme.length, 20)} 款`,
        { exact: true },
      ),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: `商家：${library.historical.merchantName}`,
        exact: true,
      })
      .click();
    await expect(rows(page, "asset")).toHaveCount(
      Math.min(20, historicalTheme.length),
    );
    await page.getByRole("button", { name: "清除筛选", exact: true }).click();
    await page
      .getByRole("textbox", { name: "搜索作品", exact: true })
      .fill(old.item.title!);
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    const matching = all.items.filter((item) =>
      item.item.title?.includes(old.item.title!),
    );
    await expect(rows(page, "asset")).toHaveCount(matching.length);
    await expect(stats).toContainText(`已收集 ${all.stats.uniqueItems} 款`);
    await page
      .getByRole("textbox", { name: "搜索作品", exact: true })
      .fill("不存在的作品-asset-library-negative");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await expect(
      page.getByText("没有符合条件的作品", { exact: true }),
    ).toBeVisible();
    await expect(stats).toContainText(`已收集 ${all.stats.uniqueItems} 款`);
    await page.getByRole("button", { name: "清除筛选", exact: true }).click();
    await page
      .getByRole("button", { name: "加载更多作品", exact: true })
      .click();
    await expect(rows(page, "asset")).toHaveCount(all.total);
    await page.getByRole("button", { name: "刷新背包", exact: true }).click();
    await expect(rows(page, "asset")).toHaveCount(20);

    const entitlements = EntitlementLibraryPage.parse(
      await fixture.read("/me/entitlement-library?limit=100"),
    );
    await page.getByRole("button", { name: "我的权益", exact: true }).click();
    await expect(rows(page, "entitlement")).toHaveCount(20);
    for (let count = 40; count < entitlements.total + 20; count += 20) {
      await page
        .getByRole("button", { name: "加载更多权益", exact: true })
        .click();
      await expect(rows(page, "entitlement")).toHaveCount(
        Math.min(count, entitlements.total),
      );
    }
    expect(
      await rows(page, "entitlement").evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-testid")),
      ),
    ).toEqual(entitlements.items.map((value) => `entitlement-${value.id}`));
    for (const [state, label] of [
      ["expired", "授权已到期"],
      ["exhausted", "可用次数已用完"],
    ] as const) {
      const entitlement = entitlements.items.find(
        (value) => value.permissionState === state,
      )!;
      expect(
        entitlement,
        `Fixture must contain ${state} authorization`,
      ).toBeTruthy();
      await expect(row(page, `entitlement-${entitlement.id}`)).toContainText(
        label,
      );
      await row(page, `entitlement-${entitlement.id}`)
        .getByRole("button", {
          name: `查看权益：${entitlement.title}`,
          exact: true,
        })
        .click();
      await expect(row(page, `entitlement-${entitlement.id}`)).toContainText(
        label,
      );
      if (state === "exhausted")
        await expect(row(page, `entitlement-${entitlement.id}`)).toContainText(
          "剩余次数：0",
        );
      await expect(
        page.getByRole("button", { name: /下载|购买|打码/ }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: "返回", exact: true }).click();
      await expect(page).toHaveURL(/\/entitlements$/);
    }
    await page.screenshot({
      path: "test-results/mobile-library-entitlements.png",
    });
    const draws = DrawLibraryPage.parse(
      await fixture.read("/me/draw-library?limit=100"),
    );
    await page.goto("/draws");
    await expect(rows(page, "draw")).toHaveCount(draws.total);
    const diamond = draws.items.find(
      (value) => value.chargedDiamonds > 0 && value.chargedTickets === 0,
    )!;
    const ticket = draws.items.find(
      (value) => value.chargedTickets > 0 && value.chargedDiamonds === 0,
    )!;
    expect(diamond).toBeTruthy();
    expect(ticket).toBeTruthy();
    await expect(row(page, `draw-${diamond.id}`)).toContainText(
      `消耗 ${diamond.chargedDiamonds} 钻石`,
    );
    await expect(row(page, `draw-${ticket.id}`)).toContainText(
      `消耗 ${ticket.chargedTickets} 扭蛋券`,
    );
    expect(
      (await rows(page, "draw").allTextContents()).every(
        (text) => !text.includes("免费"),
      ),
    ).toBe(true);
    await row(page, `draw-${ticket.id}`)
      .getByRole("button", { name: `查看抽取详情：${ticket.id}`, exact: true })
      .click();
    await expect(row(page, `draw-${ticket.id}`)).toContainText(
      `抽取后余额：钻石 ${ticket.walletAfterDiamonds} · 扭蛋券 ${ticket.walletAfterTickets}`,
    );
    await page.screenshot({
      path: "test-results/mobile-library-ticket-draw.png",
    });
    expect(await fixture.snapshot()).toEqual(before);
  } finally {
    await fixture.cleanup();
  }
});

test("作品档案故障恢复：首屏错误可重试，作品和逐次权益续页失败保留已有记录", async ({
  page,
}) => {
  await reserveAuthRequests(2, 0, 1);
  const fixture = await libraryFixture();
  try {
    const before = await fixture.snapshot();
    await login(page, fixture.a);
    const failPages = async (
      pathname: string,
      pattern: string,
      noun: string,
    ) => {
      let first = true,
        next = true;
      await page.route(pattern, async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname !== pathname || url.searchParams.get("limit") !== "20")
          return route.continue();
        const cursor = url.searchParams.has("cursor");
        if ((!cursor && first) || (cursor && next)) {
          if (cursor) next = false;
          else first = false;
          await route.fulfill({
            status: 503,
            json: { message: `测试${noun}${cursor ? "续页" : "首屏"}中断` },
          });
        } else await route.continue();
      });
    };
    await failPages(
      "/api/me/asset-library",
      "**/api/me/asset-library?*",
      "作品",
    );
    await page.goto("/backpack");
    await expect(page.getByRole("alert")).toContainText("测试作品首屏中断");
    await expect(row(page, "library-stats")).toHaveCount(0);
    await expect(page.getByText("还没有藏品", { exact: true })).toHaveCount(0);
    await page
      .getByRole("button", { name: "重新加载作品", exact: true })
      .click();
    await expect(rows(page, "asset")).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多作品", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试作品续页中断");
    await expect(rows(page, "asset")).toHaveCount(20);
    await page
      .getByRole("button", { name: "重试加载更多作品", exact: true })
      .click();
    await expect(rows(page, "asset")).toHaveCount(
      fixture.library.assetIds.length,
    );
    const primary = fixture.library.primaryAssetId;
    await failPages(
      `/api/me/asset-library/${primary}`,
      `**/api/me/asset-library/${primary}?*`,
      "获得记录",
    );
    await row(page, `asset-${primary}`)
      .getByRole("button", { name: /^查看作品：/ })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试获得记录首屏中断");
    await expect(rows(page, "entitlement")).toHaveCount(0);
    await page
      .getByRole("button", { name: "重新加载获得记录", exact: true })
      .click();
    await expect(rows(page, "entitlement")).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多获得记录", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试获得记录续页中断");
    await expect(rows(page, "entitlement")).toHaveCount(20);
    await expect(row(page, `asset-${primary}`)).toContainText("已获得 21 份");
    await page
      .getByRole("button", { name: "重试加载更多获得记录", exact: true })
      .click();
    await expect(rows(page, "entitlement")).toHaveCount(21);
    await page
      .getByRole("button", { name: "刷新作品详情", exact: true })
      .click();
    await expect(rows(page, "entitlement")).toHaveCount(20);
    await failPages(
      "/api/me/entitlement-library",
      "**/api/me/entitlement-library?*",
      "权益",
    );
    await page.goto("/entitlements");
    await expect(page.getByRole("alert")).toContainText("测试权益首屏中断");
    await expect(page.getByText("暂无权益记录", { exact: true })).toHaveCount(
      0,
    );
    await page
      .getByRole("button", { name: "重新加载权益", exact: true })
      .click();
    await expect(rows(page, "entitlement")).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多权益", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试权益续页中断");
    await expect(rows(page, "entitlement")).toHaveCount(20);
    await page
      .getByRole("button", { name: "重试加载更多权益", exact: true })
      .click();
    await expect(rows(page, "entitlement")).toHaveCount(40);
    await failPages(
      "/api/me/draw-library",
      "**/api/me/draw-library?*",
      "抽取记录",
    );
    await page.goto("/draws");
    await expect(page.getByRole("alert")).toContainText("测试抽取记录首屏中断");
    await expect(page.getByText("暂无抽取记录", { exact: true })).toHaveCount(
      0,
    );
    await page
      .getByRole("button", { name: "重新加载抽取记录", exact: true })
      .click();
    await expect(rows(page, "draw")).toHaveCount(
      fixture.library.drawIds.length,
    );
    expect(await fixture.snapshot()).toEqual(before);
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await fixture.cleanup();
  }
});

for (const sameAccount of [false, true]) {
  test(`作品档案迟到响应：${sameAccount ? "同账号退出重登" : "切换另一个账号"}隔离旧会话`, async ({
    page,
  }) => {
    await reserveAuthRequests(3, 0, 1);
    const fixture = await libraryFixture(3, 2);
    const started = deferred(),
      release = deferred(),
      finished = deferred();
    let held = false;
    try {
      let before = await fixture.snapshot();
      await login(page, fixture.a);
      await page.goto("/profile");
      await page.route("**/api/me/asset-library?*", async (route) => {
        const url = new URL(route.request().url());
        if (
          !held &&
          url.searchParams.get("limit") === "20" &&
          !url.searchParams.has("cursor")
        ) {
          held = true;
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          started.resolve();
          await release.promise;
          try {
            await route.fulfill({ response });
          } catch {
            /* Session cancellation may abort its HTTP request. */
          } finally {
            finished.resolve();
          }
        } else await route.continue();
      });
      await page.getByRole("button", { name: "我的背包", exact: true }).click();
      await started.promise;
      await page.getByRole("button", { name: "返回", exact: true }).click();
      await expect(page).toHaveURL(/\/profile$/);
      await page.getByRole("button", { name: "退出登录", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "登录 / 注册", exact: true }),
      ).toBeVisible();
      if (sameAccount) {
        await fixture.library.drawAgain();
        before = await fixture.snapshot();
      }
      await page
        .getByRole("button", { name: "登录 / 注册", exact: true })
        .click();
      await submitLogin(page, sameAccount ? fixture.a : fixture.b);
      await expect(page).toHaveURL(/\/profile$/);
      await page.getByRole("button", { name: "我的背包", exact: true }).click();
      if (sameAccount) {
        await expect(row(page, "library-stats")).toContainText(
          `共获得 ${fixture.library.expectedStats.totalCopies + 1} 份`,
        );
        await expect(
          row(page, `asset-${fixture.library.ticketAssetId}`),
        ).toContainText("已获得 2 份");
      } else {
        await expect(
          page.getByText("还没有藏品", { exact: true }),
        ).toBeVisible();
        await expect(rows(page, "asset")).toHaveCount(0);
      }
      release.resolve();
      await finished.promise;
      if (sameAccount) {
        await expect(row(page, "library-stats")).toContainText(
          `共获得 ${fixture.library.expectedStats.totalCopies + 1} 份`,
        );
        await expect(
          row(page, `asset-${fixture.library.ticketAssetId}`),
        ).toContainText("已获得 2 份");
      } else {
        await expect(rows(page, "asset")).toHaveCount(0);
        for (const [route, endpoint, id, kind] of [
          [
            "asset-detail",
            "asset-library",
            fixture.library.historicalAssetId,
            "asset",
          ],
          [
            "entitlement-detail",
            "entitlement-library",
            fixture.library.entitlementIds[0],
            "entitlement",
          ],
          ["draw-detail", "draw-library", fixture.library.drawIds[0], "draw"],
        ] as const) {
          const denied = page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === `/api/me/${endpoint}/${id}`,
          );
          await page.goto(`/${route}?id=${id}`);
          expect((await denied).status()).toBe(404);
          await expect(page.getByRole("alert")).toBeVisible();
          await expect(rows(page, kind)).toHaveCount(0);
        }
        await page.goto("/entitlements");
        await expect(
          page.getByText("暂无权益记录", { exact: true }),
        ).toBeVisible();
        await page.goto("/draws");
        await expect(
          page.getByText("暂无抽取记录", { exact: true }),
        ).toBeVisible();
      }
      expect(await fixture.snapshot()).toEqual(before);
    } finally {
      release.resolve();
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await fixture.cleanup();
    }
  });
}
