import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const sharp = requireApi(
  "sharp",
) as typeof import("../../services/api/node_modules/sharp");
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
}
async function save(page: Page, title: string, expected = 200) {
  await page
    .getByText("存流程", { exact: true })
    .and(page.locator(":visible"))
    .click();
  await page.getByPlaceholder("流程名称（如：斜纹平铺·防盗款）").fill(title);
  const pending = page.waitForResponse(
    (r) =>
      r.url().includes("/api/me/watermark/drafts/") &&
      r.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "保存流程", exact: true }).click();
  const response = await pending;
  expect(response.status()).toBe(expected);
  return response.json();
}

test("私有水印流程：真实图片上传、跨设备重开、冲突保护、套用下载和账号隔离", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await reservePasswordLogins(3);
  const a = await createProfileFixture("水印作者A");
  const b = await createProfileFixture("水印作者B");
  const device = await browser.newContext({
    ...devices["iPhone 13"],
    baseURL: "http://127.0.0.1:3422",
  });
  const second = await device.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  second.on("pageerror", (e) => errors.push(e.message));
  const title = `云端水印-${randomUUID().slice(0, 6)}`;
  const image = await sharp({
    create: {
      width: 48,
      height: 32,
      channels: 4,
      background: { r: 200, g: 80, b: 120, alpha: 0.6 },
    },
  })
    .png()
    .toBuffer();
  try {
    await login(page, a);
    await page.goto("/watermark");
    await expect(page.getByText("我的云端流程", { exact: true })).toBeVisible();
    await expect(
      page.getByText("双层防盗 · 隐形溯源", { exact: true }),
    ).toHaveCount(0);
    await page.getByText("文字水印", { exact: true }).click();
    await page.getByPlaceholder("输入文字").fill("A作者的私人签名");
    const file = page.waitForEvent("filechooser");
    await page
      .getByText("图片", { exact: true })
      .and(page.locator(":visible"))
      .click();
    await (
      await file
    ).setFiles({ name: "签名.png", mimeType: "image/png", buffer: image });
    const created = await save(page, title);
    expect(created.revision).toBe(1);
    expect(JSON.stringify(created.recipe)).toContain("wm-asset:");
    expect(JSON.stringify(created.recipe)).not.toContain("data:image");
    await expect(
      page.getByText("已保存到云端 · 第 1 版", { exact: true }),
    ).toBeVisible();
    await page.goto(`/watermark/editor?draftId=${created.id}`);
    await expect(page.getByText("存流程", { exact: true })).toBeVisible();

    // A separate browser context has no local editor/flow data and must fetch both recipe and pixels.
    await login(second, a);
    await second.goto("/watermark");
    await second
      .getByRole("button", { name: `编辑「${title}」`, exact: true })
      .click();
    await expect(
      second
        .getByText("存流程", { exact: true })
        .and(second.locator(":visible")),
    ).toBeVisible();
    await second.screenshot({
      path: "test-results/mobile-watermark-cloud-editor.png",
      fullPage: true,
    });
    const updated = await save(second, `${title}-新版`);
    expect(updated.revision).toBe(2);
    const rejected = await save(page, `${title}-不能覆盖`, 409);
    expect(rejected.message).toContain("其他页面更新");
    await expect(
      page.getByPlaceholder("流程名称（如：斜纹平铺·防盗款）"),
    ).toHaveValue(`${title}-不能覆盖`);

    await second.goto("/watermark");
    await second
      .getByRole("button", { name: `套用「${title}-新版」`, exact: true })
      .click();
    const target = await sharp({
      create: { width: 160, height: 240, channels: 3, background: "#222222" },
    })
      .png()
      .toBuffer();
    const targetPicker = second.waitForEvent("filechooser");
    await second
      .getByText("选择你的图片，一键套用这套水印流程", { exact: true })
      .click();
    await (
      await targetPicker
    ).setFiles({ name: "目标图.png", mimeType: "image/png", buffer: target });
    const jobs: string[] = [];
    const renderEndpoint = "**/api/me/watermark/renders";
    await second.route(renderEndpoint, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      jobs.push((await response.json()).id);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：出图提交响应丢失" }),
      });
    });
    second.once("dialog", (dialog) => dialog.accept());
    await second.getByText("导出高清成品", { exact: true }).click();
    await expect.poll(() => jobs.length).toBe(1);
    await second.unroute(renderEndpoint);
    const submitted = second.waitForResponse(
      (r) =>
        r.url().endsWith("/api/me/watermark/renders") &&
        r.request().method() === "POST",
    );
    await second.getByText("导出高清成品", { exact: true }).click();
    expect((await (await submitted).json()).id).toBe(jobs[0]);
    await expect(second).toHaveURL(/\/watermark\/renders$/);
    await second.reload();
    await expect(
      second.getByText(`${title}-新版`, { exact: true }),
    ).toHaveCount(1);
    const downloadButton = second.getByRole("button", {
      name: `下载「${title}-新版」成品`,
      exact: true,
    });
    await expect(downloadButton).toBeEnabled({ timeout: 30000 });
    await second
      .getByRole("button", { name: `查看「${title}-新版」成品`, exact: true })
      .click();
    await expect(
      second.getByText(`成品预览 · ${title}-新版`, { exact: true }),
    ).toBeVisible();
    const preview = second.getByRole("img", {
      name: `「${title}-新版」成品预览`,
      exact: true,
    });
    await expect(preview).toBeVisible();
    await expect
      .poll(() =>
        preview.evaluate((node) => {
          const image = node as HTMLImageElement;
          return {
            width: image.naturalWidth,
            height: image.naturalHeight,
            loaded: image.complete,
          };
        }),
      )
      .toEqual({ width: 160, height: 240, loaded: true });
    await second.screenshot({
      path: "test-results/mobile-watermark-result-preview.png",
      fullPage: true,
    });
    await second
      .getByRole("button", { name: "关闭成品预览", exact: true })
      .click();
    await second.screenshot({
      path: "test-results/mobile-watermark-renders.png",
      fullPage: true,
    });
    const download = second.waitForEvent("download");
    await downloadButton.click();
    const output = await download;
    const outputBytes = await readFile((await output.path())!);
    const { data, info } = await sharp(outputBytes)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(160);
    expect(info.height).toBe(240);
    expect(
      [...data].filter((channel) => channel !== 34).length,
    ).toBeGreaterThan(100);

    await second.goto("/watermark");
    await second
      .getByRole("button", { name: `归档「${title}-新版」`, exact: true })
      .click();
    await expect(
      second.getByText(`${title}-新版`, { exact: true }),
    ).toHaveCount(0);
    await second.getByRole("button", { name: "已归档", exact: true }).click();
    await second
      .getByRole("button", { name: `恢复「${title}-新版」`, exact: true })
      .click();
    await second.getByRole("button", { name: "草稿", exact: true }).click();
    await expect(
      second.getByText(`${title}-新版`, { exact: true }),
    ).toBeVisible();
    await second
      .getByText("我的云端流程", { exact: true })
      .scrollIntoViewIfNeeded();
    await second.screenshot({
      path: "test-results/mobile-watermark-cloud-list.png",
      fullPage: true,
    });

    await page.goto("/profile");
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await login(page, b);
    await page.goto("/watermark/renders");
    await expect(
      page.getByText("还没有出图任务", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(`${title}-新版`, { exact: true })).toHaveCount(
      0,
    );
    await page.goto("/watermark");
    await expect(
      page.getByText("这里还没有云端流程", { exact: true }),
    ).toBeVisible();
    await page.goto(`/watermark/editor?draftId=${created.id}`);
    await expect(page.getByText("流程不存在", { exact: true })).toBeVisible();
    await page.goto("/watermark");
    await page.getByText("文字水印", { exact: true }).click();
    await expect(page.getByPlaceholder("输入文字")).toHaveValue("双击编辑");
    expect(errors).toEqual([]);
  } finally {
    await device.close();
    await a.cleanup();
    await b.cleanup();
  }
});
