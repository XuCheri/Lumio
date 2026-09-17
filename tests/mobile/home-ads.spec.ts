import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type {
  CreateHomeAdInput,
  HomeAdImageView,
  HomeAdView,
  UpdateHomeAdInput,
} from "@lumio/shared";
import { artworkImageFixture } from "../../services/api/src/testing/artwork-image-fixture";
import { reserveAuthRequests } from "./login-pacing";
const base = "http://127.0.0.1:3411/api";
async function adminClient() {
  await reserveAuthRequests(0, 0, 1);
  const response = await fetch(base + "/admin/auth/login", {
    method: "POST",
    headers: {
      origin: "http://127.0.0.1:3412",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      username: `${process.env.LUMIO_E2E_RUN_ID}-owner`,
      password: "LumioAdminTest2026!",
    }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  const ids: string[] = [];
  const call = async (path: string, method = "GET", data?: object) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        cookie,
        origin: "http://127.0.0.1:3412",
        "content-type": "application/json",
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    expect(r.ok, await r.clone().text()).toBe(true);
    return r.json();
  };
  const fields = (r: HomeAdView): UpdateHomeAdInput => ({
    title: r.title,
    subtitle: r.subtitle,
    imageUrl: r.imageUrl,
    placement: r.placement,
    sortOrder: r.sortOrder,
    targetKind: r.targetKind,
    targetId: r.targetId,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    revision: r.revision,
    status: r.status,
  });
  const create = async (
    patch: Partial<CreateHomeAdInput> = {},
    publish = true,
  ): Promise<HomeAdView> => {
    const data: CreateHomeAdInput = {
      id: randomUUID(),
      title: "首页广告测试",
      subtitle: "可公开活动",
      imageUrl: "https://ads.example.test/banner.png",
      placement: "hero",
      sortOrder: 0,
      targetKind: "mall",
      targetId: null,
      startsAt: null,
      endsAt: null,
      ...patch,
    };
    const ad = (await call("/admin/home-ads", "POST", data)) as HomeAdView;
    ids.push(ad.id);
    return publish
      ? call(`/admin/home-ads/${ad.id}`, "PUT", {
          ...fields(ad),
          status: "live",
        })
      : ad;
  };
  const archive = async (id: string) => {
    const ad = await call(`/admin/home-ads/${id}`);
    return call(`/admin/home-ads/${id}`, "PUT", {
      ...fields(ad),
      status: "archived",
    });
  };
  return {
    create,
    archive,
    upload: async (adId: string, size: number): Promise<HomeAdImageView> => {
      const data = new FormData();
      data.append("requestId", randomUUID());
      data.append(
        "file",
        new Blob([new Uint8Array(await artworkImageFixture(size))], {
          type: "image/png",
        }),
        "广告图片.png",
      );
      const response = await fetch(`${base}/admin/home-ads/${adId}/images`, {
        method: "POST",
        headers: { cookie, origin: "http://127.0.0.1:3412" },
        body: data,
      });
      expect(response.status, await response.clone().text()).toBe(201);
      return response.json();
    },
    replaceImage: async (
      adId: string,
      imageUrl: string,
    ): Promise<HomeAdView> => {
      const ad = await call(`/admin/home-ads/${adId}`);
      return call(`/admin/home-ads/${adId}`, "PUT", {
        ...fields(ad),
        imageUrl,
      });
    },
    cleanup: async () => {
      for (const id of ids) await archive(id);
    },
  };
}
async function images(page: Page) {
  await page.route("https://ads.example.test/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jHuYAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
}

test("首页真实广告：顺序切换、站内跳转、下架、空内容及接口失败恢复", async ({
  page,
}) => {
  const admin = await adminClient();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await images(page);
  try {
    const first = await admin.create({
      title: "第一条已发布广告",
      sortOrder: 1,
    });
    const second = await admin.create({
      title: "第二条仅展示广告",
      sortOrder: 2,
      targetKind: "none",
    });
    const promo = await admin.create({
      title: "运营通栏",
      placement: "promo_full",
    });
    const draft = await admin.create({ title: "未发布广告" }, false);
    await page.goto("/");
    await expect(page.getByTestId(`home-ad-${first.id}`)).toBeVisible();
    await expect(page.getByTestId(`home-ad-${promo.id}`)).toBeVisible();
    await expect(page.getByTestId(`home-ad-${draft.id}`)).toHaveCount(0);
    await expect(page.getByText("预热活动", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "下一条广告", exact: true }).click();
    await expect(page.getByTestId(`home-ad-${second.id}`)).toBeVisible();
    const url = page.url();
    await page.getByTestId(`home-ad-${second.id}`).click({ force: true });
    await expect(page).toHaveURL(url);
    await page.getByRole("button", { name: "上一条广告", exact: true }).click();
    await page.getByTestId(`home-ad-${first.id}`).click();
    await expect(page).toHaveURL(/\/mall$/);
    await page.route("**/api/catalog/home-ads", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：广告接口不可用" }),
      }),
    );
    await page.getByText("首页", { exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId(`home-ad-${first.id}`)).toHaveCount(0, {
      timeout: 15000,
    });
    await page.unroute("**/api/catalog/home-ads");
    await page.reload();
    await expect(page.getByTestId(`home-ad-${first.id}`)).toBeVisible();
    await page.screenshot({
      path: "test-results/home-ads-mobile.png",
      fullPage: true,
    });
    await admin.archive(first.id);
    await page.reload();
    await expect(page.getByTestId(`home-ad-${first.id}`)).toHaveCount(0);
    await expect(page.getByTestId(`home-ad-${second.id}`)).toBeVisible();
    await admin.archive(second.id);
    await admin.archive(promo.id);
    await page.reload();
    await expect(page.getByTestId("home-ads-hero")).toHaveCount(0);
    await expect(page.getByTestId("home-ads-promo_full")).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await admin.cleanup();
  }
});

test("上传广告图在真实首页解码展示，保存换图后替换，下架后隐藏且图片拒绝公开读取", async ({
  page,
}) => {
  const admin = await adminClient();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const id = randomUUID();
    const first = await admin.upload(id, 192);
    const ad = await admin.create({
      id,
      title: "本地上传广告",
      imageUrl: first.imageUrl,
      targetKind: "none",
    });
    const rendered = page.getByTestId(`home-ad-${id}`).locator("img");
    const expectDecoded = async (receipt: HomeAdImageView) => {
      await expect(page.getByTestId(`home-ad-${id}`)).toBeVisible();
      await expect(rendered).toHaveCount(1);
      await expect
        .poll(() =>
          rendered.evaluate((image: HTMLImageElement) => ({
            complete: image.complete,
            width: image.naturalWidth,
            height: image.naturalHeight,
            url: image.currentSrc,
          })),
        )
        .toEqual({
          complete: true,
          width: receipt.width,
          height: receipt.height,
          url: new URL(receipt.imageUrl, page.url()).href,
        });
      await rendered.evaluate((image: HTMLImageElement) => image.decode());
    };
    const firstResponse = page.waitForResponse(
      (response) => new URL(response.url()).pathname === first.imageUrl,
    );
    await page.goto("/");
    const downloaded = await firstResponse;
    expect(downloaded.status()).toBe(200);
    expect(downloaded.headers()["content-type"]).toContain("image/webp");
    expect(downloaded.headers()["cache-control"]).toContain("no-store");
    expect((await downloaded.body()).length).toBe(first.bytes);
    await expectDecoded(first);
    const second = await admin.upload(ad.id, 128);
    await page.reload();
    await expectDecoded(first);
    expect((await page.request.get(second.imageUrl)).status()).toBe(404);
    await admin.replaceImage(ad.id, second.imageUrl);
    await page.reload();
    await expectDecoded(second);
    expect((await page.request.get(first.imageUrl)).status()).toBe(404);
    await page.screenshot({
      path: "test-results/home-ad-upload-mobile.png",
      fullPage: true,
    });
    await admin.archive(ad.id);
    await page.reload();
    await expect(page.getByTestId(`home-ad-${id}`)).toHaveCount(0);
    expect((await page.request.get(second.imageUrl)).status()).toBe(404);
    expect(errors).toEqual([]);
  } finally {
    await admin.cleanup();
  }
});

test("设备时间错误时按服务端时间到期隐藏，未来排期不提前展示", async ({
  page,
}) => {
  const admin = await adminClient();
  await images(page);
  await page.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now() - 5 * 365 * 86400000;
  });
  try {
    const future = await admin.create({
      title: "明日广告",
      startsAt: new Date(Date.now() + 3600000).toISOString(),
      endsAt: new Date(Date.now() + 7200000).toISOString(),
    });
    const expiring = await admin.create({
      title: "即将结束广告",
      placement: "promo_left",
      endsAt: new Date(Date.now() + 10000).toISOString(),
    });
    let requests = 0;
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/catalog/home-ads") requests++;
    });
    await page.goto("/");
    await expect(page.getByTestId(`home-ad-${expiring.id}`)).toBeVisible();
    await expect(page.getByTestId(`home-ad-${future.id}`)).toHaveCount(0);
    await expect(page.getByTestId(`home-ad-${expiring.id}`)).toHaveCount(0, {
      timeout: 15000,
    });
    expect(requests).toBe(1);
  } finally {
    await admin.cleanup();
  }
});
