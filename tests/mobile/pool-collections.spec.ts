import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { PoolDraftView, PoolCollectionPage } from "@lumio/shared";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { createPoolPublishingFixture } from "../../services/api/src/testing/pool-publishing-fixture";
import { reserveAuthRequests, reservePasswordLogins } from "./login-pacing";
import { createPoolCollectionFixture } from "../../services/api/src/testing/pool-collection-fixture";

type Account = Awaited<ReturnType<typeof createProfileFixture>>;
test.setTimeout(150_000);

async function submitLogin(page: Page, account: Account) {
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByText("登录", { exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}
async function login(page: Page, account: Account) {
  await page.goto("/login");
  await submitLogin(page, account);
}
async function logout(page: Page) {
  await page.goto("/profile");
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "登录 / 注册", exact: true }),
  ).toBeVisible();
}
async function collections(page: Page, kind: "favorites" | "history") {
  return page.evaluate(async (kind) => {
    const token = JSON.parse(localStorage.getItem("lumio-auth-token")!);
    const response = await fetch(
      `/api/me/collections?kind=${kind}&page=1&pageSize=50`,
      {
        headers: { authorization: `Bearer ${token.accessToken}` },
      },
    );
    if (!response.ok)
      throw new Error(`collection query failed: ${response.status}`);
    return response.json();
  }, kind) as Promise<PoolCollectionPage>;
}
async function expectDecodedCollectionCover(
  page: Page,
  poolId: string,
  title: string,
) {
  const entry = page.getByTestId(`collection-entry-${poolId}`);
  const image = entry.getByRole("img", { name: `${title}封面`, exact: true });
  await expect(image).toHaveCount(1);
  await expect
    .poll(() =>
      image.evaluate(
        (element: HTMLImageElement) =>
          element.complete &&
          element.naturalWidth > 0 &&
          element.naturalHeight > 0,
      ),
    )
    .toBe(true);
  await image.evaluate((element: HTMLImageElement) => element.decode());
  await expect(image).toHaveCSS("opacity", "1");
  const src = await image.evaluate(
    (element: HTMLImageElement) => element.currentSrc,
  );
  expect(new URL(src).pathname).toMatch(/^\/api\/catalog\/items\/.+\/preview$/);
  const response = await page.request.get(src);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/webp");
  await expect(entry).not.toContainText(poolId);
}

async function publishedPool() {
  const api = "http://127.0.0.1:3411/api",
    origin = "http://127.0.0.1:3412";
  let cookie = "";
  const request = (path: string, init: RequestInit = {}) =>
    fetch(api + path, {
      ...init,
      headers: { cookie, ...init.headers },
    });
  const json = (body: object, method = "POST") => ({
    method,
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const response = await request(
    "/admin/auth/login",
    json({
      username: `${process.env.LUMIO_E2E_RUN_ID}-owner`,
      password: "LumioAdminTest2026!",
    }),
  );
  expect(response.status).toBe(200);
  cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  const fixture = await createPoolPublishingFixture(request, origin);
  const publication = await request(
    `/admin/pool-drafts/${fixture.id}/publish`,
    json({
      requestId: randomUUID(),
      draftRevision: 1,
      poolRevision: 0,
    }),
  );
  expect(publication.status).toBe(201);
  const view = (await publication.json()) as PoolDraftView;
  return {
    ...fixture,
    async stop() {
      const response = await request(
        `/admin/pool-drafts/${fixture.id}/availability`,
        json(
          {
            poolRevision: view.publication!.revision,
            status: "ended",
          },
          "PUT",
        ),
      );
      expect(response.status, await response.text()).toBe(200);
    },
  };
}

test("收藏与浏览：游客不继承旧设备记录，真实收藏跨浏览器同步并隔离账号", async ({
  page,
  browser,
}) => {
  await reserveAuthRequests(4, 0, 1);
  const a = await createProfileFixture("收藏账号甲"),
    b = await createProfileFixture("收藏账号乙");
  const pool = await publishedPool();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.addInitScript(
      ({ poolId }) =>
        localStorage.setItem(
          "lumio-collections",
          JSON.stringify({
            state: { favorites: [poolId], browsed: [poolId] },
            version: 1,
          }),
        ),
      { poolId: pool.id },
    );
    await page.goto("/favorites");
    await expect(page).toHaveURL(/\/login$/);
    await submitLogin(page, a);
    await page.goto("/favorites");
    await expect(page.getByText(pool.title, { exact: true })).toHaveCount(0);
    expect((await collections(page, "favorites")).total).toBe(0);
    expect((await collections(page, "history")).total).toBe(0);
    await page.goto(`/pool/${pool.id}`);
    await page.getByRole("button", { name: "收藏奖池", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "取消收藏", exact: true }),
    ).toBeVisible();
    await expect
      .poll(async () =>
        (await collections(page, "history")).items.map((r) => r.poolId),
      )
      .toEqual([pool.id]);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "取消收藏", exact: true }),
    ).toBeVisible();
    expect(
      (await collections(page, "favorites")).items.map((r) => r.poolId),
    ).toEqual([pool.id]);
    const second = await browser.newContext({
      baseURL: "http://127.0.0.1:3422",
    });
    try {
      const other = await second.newPage();
      await login(other, a);
      await other.goto("/favorites");
      await expect(other.getByText(pool.title, { exact: true })).toBeVisible();
      await expectDecodedCollectionCover(other, pool.id, pool.title);
      await expect(
        other.getByTestId(`collection-remove-${pool.id}`),
      ).toHaveText("取消收藏");
      await expect(
        other.getByTestId(`collection-remove-${pool.id}`),
      ).toHaveAccessibleName(`取消收藏 ${pool.title}`);
      await other.screenshot({
        path: "test-results/mobile-collections.png",
        fullPage: true,
      });
      await other.goto("/history");
      await expect(other.getByText(pool.title, { exact: true })).toBeVisible();
      await expectDecodedCollectionCover(other, pool.id, pool.title);
      await other.screenshot({
        path: "test-results/mobile-collection-history.png",
        fullPage: true,
      });
    } finally {
      await second.close();
    }
    await logout(page);
    await login(page, b);
    await page.goto("/favorites");
    await expect(page.getByText(pool.title, { exact: true })).toHaveCount(0);
    expect((await collections(page, "favorites")).total).toBe(0);
    expect((await collections(page, "history")).total).toBe(0);
    await logout(page);
    await login(page, a);
    await page.goto("/favorites");
    await expect(page.getByText(pool.title, { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await b.cleanup();
    await a.cleanup();
  }
});

test("收藏：真实写入丢响应可按目标重试，目录故障可恢复，下架记录可移除", async ({
  page,
}) => {
  await reserveAuthRequests(1, 0, 1);
  const account = await createProfileFixture("收藏失败恢复"),
    pool = await publishedPool();
  try {
    await login(page, account);
    await page.goto(`/pool/${pool.id}`);
    const endpoint = `**/api/me/collections/${pool.id}/favorite`;
    const bodies: unknown[] = [];
    await page.route(endpoint, async (route) => {
      bodies.push(route.request().postDataJSON());
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：收藏响应丢失" }),
      });
    });
    await page.getByRole("button", { name: "收藏奖池", exact: true }).click();
    await expect(page.getByText(/收藏响应丢失/)).toBeVisible();
    expect((await collections(page, "favorites")).total).toBe(1);
    await page.unroute(endpoint);
    page.on("request", (r) => {
      if (
        r.method() === "PUT" &&
        r.url().endsWith(`/collections/${pool.id}/favorite`)
      )
        bodies.push(r.postDataJSON());
    });
    await page.getByRole("button", { name: "重试收藏", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "取消收藏", exact: true }),
    ).toBeVisible();
    expect(bodies).toEqual([{ favorite: true }, { favorite: true }]);
    expect((await collections(page, "favorites")).total).toBe(1);
    await page.route("**/api/catalog/pools", (route) => route.abort("failed"));
    await page.goto("/favorites");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(
      page.getByText("该奖池当前不可用", { exact: true }),
    ).toHaveCount(0);
    await page.unroute("**/api/catalog/pools");
    await page.getByRole("button", { name: "重新加载", exact: true }).click();
    await expect(page.getByText(pool.title, { exact: true })).toBeVisible();
    await pool.stop();
    await page.reload();
    await expect(
      page.getByText("该奖池当前不可用", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByTestId(`collection-entry-${pool.id}`),
    ).not.toContainText(pool.id);
    await expect(
      page.getByTestId(`collection-remove-${pool.id}`),
    ).toHaveAccessibleName("取消收藏不可用奖池");
    await page.getByTestId(`collection-remove-${pool.id}`).click();
    await expect
      .poll(async () => (await collections(page, "favorites")).total)
      .toBe(0);
    await page.reload();
    await expect(
      page.getByText("该奖池当前不可用", { exact: true }),
    ).toHaveCount(0);
    expect(
      (await collections(page, "history")).items.map((r) => r.poolId),
    ).toEqual([pool.id]);
  } finally {
    await account.cleanup();
  }
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

test("收藏与浏览：真实分页读取，末页移除后回到有效页", async ({ page }) => {
  await reservePasswordLogins(1);
  const account = await createProfileFixture("收藏分页账号");
  const fixture = await createPoolCollectionFixture(21);
  try {
    await login(page, account);
    await page.evaluate(async (ids) => {
      const token = JSON.parse(localStorage.getItem("lumio-auth-token")!);
      for (const id of ids) {
        for (const action of ["favorite", "view"]) {
          const response = await fetch(`/api/me/collections/${id}/${action}`, {
            method: action === "favorite" ? "PUT" : "POST",
            headers: {
              authorization: `Bearer ${token.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify(
              action === "favorite" ? { favorite: true } : {},
            ),
          });
          if (!response.ok)
            throw new Error(
              `collection fixture write failed: ${response.status}`,
            );
        }
      }
    }, fixture.ids);
    await page.goto("/favorites");
    await expect(
      page.getByText(fixture.pools[20]!.title, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(fixture.pools[0]!.title, { exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "下一页", exact: true }).click();
    await expect(
      page.getByText(fixture.pools[0]!.title, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "下一页", exact: true }),
    ).toBeDisabled();
    await page.getByTestId(`collection-remove-${fixture.ids[0]}`).click();
    await expect
      .poll(async () => (await collections(page, "favorites")).total)
      .toBe(20);
    await expect(
      page.getByText(fixture.pools[20]!.title, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "上一页", exact: true }),
    ).toBeDisabled();
    await page.goto("/history");
    await page.getByRole("button", { name: "下一页", exact: true }).click();
    await expect(
      page.getByText(fixture.pools[0]!.title, { exact: true }),
    ).toBeVisible();
    expect((await collections(page, "history")).total).toBe(21);
  } finally {
    await account.cleanup();
    await fixture.cleanup();
  }
});
test("收藏：离页并切换账号后，迟到的旧账号列表不会显示到新账号", async ({
  page,
}) => {
  await reserveAuthRequests(2, 0, 1);
  const a = await createProfileFixture("迟到收藏甲"),
    b = await createProfileFixture("迟到收藏乙");
  const pool = await publishedPool();
  const started = deferred(),
    release = deferred(),
    finished = deferred();
  try {
    await login(page, a);
    await page.goto(`/pool/${pool.id}`);
    await page.getByRole("button", { name: "收藏奖池", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "取消收藏", exact: true }),
    ).toBeVisible();
    await page.goto("/profile");
    await page.route("**/api/me/collections?*", async (route) => {
      if (!route.request().url().includes("kind=favorites"))
        return route.continue();
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      const body = await response.json();
      if (!body.items.some((r: { poolId: string }) => r.poolId === pool.id))
        return route.fulfill({ response });
      started.resolve();
      await release.promise;
      try {
        await route.fulfill({ response });
      } catch {
        /* Navigation may abort the old request. */
      } finally {
        finished.resolve();
      }
    });
    await page.getByText("收藏袋", { exact: true }).click();
    await started.promise;
    await page.getByRole("button", { name: "返回", exact: true }).click();
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await page
      .getByRole("button", { name: "登录 / 注册", exact: true })
      .click();
    await submitLogin(page, b);
    release.resolve();
    await finished.promise;
    await page.unroute("**/api/me/collections?*");
    await page.getByText("收藏袋", { exact: true }).click();
    await expect(page).toHaveURL(/\/favorites$/);
    await expect(page.getByText(pool.title, { exact: true })).toHaveCount(0);
    expect((await collections(page, "favorites")).total).toBe(0);
  } finally {
    release.resolve();
    await page.unroute("**/api/me/collections?*");
    await b.cleanup();
    await a.cleanup();
  }
});
