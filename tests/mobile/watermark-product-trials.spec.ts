import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { createOwnWatermarkProductFixture } from "../../services/api/src/testing/own-watermark-product-fixture";
import { requireTestDatabaseUrl } from "../../services/api/src/testing/postgres";
import { reserveAuthRequests } from "./login-pacing";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const { PrismaClient } = requireApi(
  "@prisma/client",
) as typeof import("../../services/api/node_modules/@prisma/client");
const sharp = requireApi(
  "sharp",
) as typeof import("../../services/api/node_modules/sharp");
type Account = Awaited<ReturnType<typeof createProfileFixture>>;
const png = (color: string, width = 48, height = 32) =>
  sharp({ create: { width, height, channels: 4, background: color } })
    .png()
    .toBuffer();
test.setTimeout(120_000);
async function login(page: Page, account: Account) {
  await page.goto("/login");
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByText("登录", { exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}
async function pick(page: Page, name: string, buffer: Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name, exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: "synthetic-trial.png", mimeType: "image/png", buffer });
}
async function headers(page: Page) {
  return page.evaluate(() => ({
    authorization: `Bearer ${JSON.parse(localStorage.getItem("lumio-auth-token")!).accessToken}`,
  }));
}
function database() {
  return new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
}

test("固定商品版本：水印坊进入、必填校验、真实 Worker 和丢响应同任务重试", async ({
  page,
}) => {
  await reserveAuthRequests(1, 0, 0);
  const account = await createProfileFixture("固定商品作者"),
    prisma = database();
  const fixture = await createOwnWatermarkProductFixture(
    prisma,
    account.user.id,
  );
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await login(page, account);
    await page.goto("/watermark");
    await page
      .getByRole("button", { name: "我的商品版本", exact: true })
      .click();
    await page
      .getByRole("button", { name: `查看商品：${fixture.title}`, exact: true })
      .click();
    await page
      .getByRole("button", { name: "试运行第 1 版", exact: true })
      .click();
    await expect(
      page.getByText("固定商品第 1 版 · 来源草稿第 1 版", { exact: true }),
    ).toBeVisible();
    const privateView = await page.request.get(
      `/api/me/watermark/products/${fixture.productId}/versions/${fixture.versionId}`,
      { headers: await headers(page) },
    );
    expect(privateView.status()).toBe(200);
    const version = await privateView.json();
    expect(version).not.toHaveProperty("recipe");
    expect(version).not.toHaveProperty("doc");
    expect(version.canRender).toBe(true);
    await pick(page, "选择底图", await png("#eeeeee", 160, 240));
    await page.getByRole("button", { name: "提交试运行", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("请填写试运行文字");
    await page.getByLabel("试运行文字", { exact: true }).fill("My Signature");
    await page.getByRole("button", { name: "提交试运行", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("请填写试运行LOGO");
    await pick(page, "替换 LOGO：试运行LOGO", await png("#00ff00"));
    await expect(
      page.getByRole("button", { name: "移除 LOGO：试运行LOGO", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/mobile-product-trial-inputs.png",
      fullPage: true,
    });
    const path = `**/api/me/watermark/products/${fixture.productId}/versions/${fixture.versionId}/renders`;
    const requests: unknown[] = [];
    let renderId = "";
    await page.route(path, async (route) => {
      requests.push(route.request().postDataJSON());
      if (requests.length === 1) {
        const real = await route.fetch();
        expect(real.status()).toBe(201);
        const result = await real.json();
        renderId = result.id;
        expect(result.sourceProduct).toEqual({
          id: fixture.productId,
          versionId: fixture.versionId,
          version: 1,
          title: fixture.versionTitle,
        });
        await route.abort("failed");
      } else await route.continue();
    });
    await page.getByRole("button", { name: "提交试运行", exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(
      page.getByLabel("试运行文字", { exact: true }),
    ).not.toBeEditable();
    await expect(
      page.getByRole("button", { name: "更换底图", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "重试提交", exact: true }).click();
    await expect(page).toHaveURL(/\/watermark\/renders$/);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    const downloadButton = page.getByRole("button", {
      name: `下载「${fixture.versionTitle}」成品`,
      exact: true,
    });
    await expect(downloadButton).toBeEnabled({ timeout: 40_000 });
    await expect(
      page.getByText(
        `商品固定版本：${fixture.versionTitle} · 第 1 版（作者试运行）`,
        { exact: true },
      ),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: `查看「${fixture.versionTitle}」成品`,
        exact: true,
      })
      .click();
    const preview = page.getByRole("img", {
      name: `「${fixture.versionTitle}」成品预览`,
      exact: true,
    });
    await expect(preview).toBeVisible();
    await expect
      .poll(() =>
        preview.evaluate(
          (element: HTMLImageElement) =>
            element.complete &&
            element.naturalWidth === 160 &&
            element.naturalHeight === 240,
        ),
      )
      .toBe(true);
    await preview.evaluate((element: HTMLImageElement) => element.decode());
    await expect(preview).toHaveCSS("opacity", "1");
    const download = page.waitForEvent("download");
    await downloadButton.click();
    const file = await (await download).path();
    expect(file).not.toBeNull();
    const raw = await sharp(await readFile(file!))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([raw.info.width, raw.info.height]).toEqual([160, 240]);
    const pixel = (x: number, y: number) => [
      ...raw.data.subarray(
        (y * raw.info.width + x) * 4,
        (y * raw.info.width + x) * 4 + 4,
      ),
    ];
    expect(pixel(40, 60)).toEqual([255, 0, 0, 255]);
    expect(pixel(120, 60)).toEqual([0, 255, 0, 255]);
    expect(pixel(0, 0)).toEqual([238, 238, 238, 255]);
    const rows = await prisma.watermarkRenderJob.findMany({
      where: { userId: account.user.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(renderId);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: "test-results/mobile-product-trial-result.png",
      fullPage: true,
    });
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await fixture.cleanup();
    await account.cleanup();
    await prisma.$disconnect();
  }
});

test("固定商品权限：账号切换无旧列表，旧版本不可访问；归档禁止新试运行", async ({
  page,
}) => {
  await reserveAuthRequests(2, 0, 0);
  const author = await createProfileFixture("商品作者A"),
    other = await createProfileFixture("商品作者B"),
    prisma = database();
  const fixture = await createOwnWatermarkProductFixture(
    prisma,
    author.user.id,
  );
  try {
    await login(page, author);
    await page.goto(
      `/watermark/product-apply?productId=${fixture.productId}&versionId=${fixture.versionId}`,
    );
    await expect(
      page.getByRole("button", { name: "选择底图", exact: true }),
    ).toBeEnabled();
    await prisma.watermarkProduct.update({
      where: { id: fixture.productId },
      data: { status: "archived" },
    });
    await page.reload();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "选择底图", exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "提交试运行", exact: true }),
    ).toBeDisabled();
    await page.goto("/profile");
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "登录 / 注册", exact: true }),
    ).toBeVisible();
    await login(page, other);
    await page.goto("/watermark/products");
    await expect(page.getByText("暂无商品版本", { exact: true })).toBeVisible();
    await expect(page.getByText(fixture.title, { exact: true })).toHaveCount(0);
    await page.goto(
      `/watermark/product-apply?productId=${fixture.productId}&versionId=${fixture.versionId}`,
    );
    await expect(
      page.getByText("无法加载商品版本，请返回列表或重试", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "选择底图", exact: true }),
    ).toHaveCount(0);
    const response = await page.request.get(
      `/api/me/watermark/products/${fixture.productId}/versions/${fixture.versionId}`,
      { headers: await headers(page) },
    );
    expect(response.status()).toBe(404);
  } finally {
    await fixture.cleanup();
    await author.cleanup();
    await other.cleanup();
    await prisma.$disconnect();
  }
});

test("商品固定版本分页和切换：第 21 项可打开，版本切换不继承底图及替换值", async ({
  page,
}) => {
  await reserveAuthRequests(1, 0, 0);
  const author = await createProfileFixture("多版本作者"),
    prisma = database();
  const fixture = await createOwnWatermarkProductFixture(
    prisma,
    author.user.id,
  );
  try {
    const second = await fixture.addVersion();
    for (let i = 3; i <= 21; i++) await fixture.addVersion();
    await login(page, author);
    await page.goto(`/watermark/products?productId=${fixture.productId}`);
    await expect(
      page.getByRole("button", { name: "试运行第 21 版", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "试运行第 1 版", exact: true }),
    ).toHaveCount(0);
    const response = page.waitForResponse(
      (r) =>
        r
          .url()
          .includes(
            `/api/me/watermark/products/${fixture.productId}/versions?page=2`,
          ) && r.request().method() === "GET",
    );
    await page.getByRole("button", { name: "下一页", exact: true }).click();
    const actual = await response;
    expect(actual.status()).toBe(200);
    expect(await actual.json()).toMatchObject({
      page: 2,
      total: 21,
      items: [{ id: fixture.versionId, version: 1 }],
    });
    await page
      .getByRole("button", { name: "试运行第 1 版", exact: true })
      .click();
    await pick(page, "选择底图", await png("#eeeeee", 160, 240));
    await page.getByLabel("试运行文字", { exact: true }).fill("第一版的文字");
    await page
      .getByRole("button", { name: "返回商品版本", exact: true })
      .click();
    await page
      .getByRole("button", { name: "试运行第 2 版", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`versionId=${second.versionId}$`));
    await expect(
      page.getByRole("button", { name: "选择底图", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("试运行文字", { exact: true })).toHaveValue(
      "",
    );
    await expect(
      page.getByRole("button", { name: "提交试运行", exact: true }),
    ).toBeDisabled();
    await page.goto(
      `/watermark/product-apply?productId=${fixture.productId}&versionId=${fixture.versionId}`,
    );
    await expect(
      page.getByRole("button", { name: "选择底图", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("试运行文字", { exact: true })).toHaveValue(
      "",
    );
  } finally {
    await fixture.cleanup();
    await author.cleanup();
    await prisma.$disconnect();
  }
});
