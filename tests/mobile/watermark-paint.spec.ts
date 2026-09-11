import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const sharp = requireApi(
  "sharp",
) as typeof import("../../services/api/node_modules/sharp");
async function halves(
  width: number,
  height: number,
  left: string,
  right: string,
) {
  return sharp({ create: { width, height, channels: 4, background: left } })
    .composite([
      {
        input: await sharp({
          create: { width: width / 2, height, channels: 4, background: right },
        })
          .png()
          .toBuffer(),
        left: width / 2,
        top: 0,
      },
    ])
    .png()
    .toBuffer();
}
async function draw(page: Page, y: number) {
  const bounds = await page.getByTestId("paint-canvas").boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(
    bounds!.x + bounds!.width * 0.2,
    bounds!.y + bounds!.height * y,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds!.x + bounds!.width * 0.8,
    bounds!.y + bounds!.height * y,
    { steps: 20 },
  );
  await page.mouse.up();
}

test("绘制流程记录笔画，取消不保存，云端重开后在新图重放并下载真实成品", async ({
  page,
}) => {
  test.setTimeout(150000);
  await reservePasswordLogins(1);
  const account = await createProfileFixture("Paint author");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const title = `绘制验证-${randomUUID().slice(0, 6)}`;
  try {
    await page.goto("/login");
    await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
    await page.getByPlaceholder("请输入密码").fill(account.password);
    await page.getByText("我已阅读并同意", { exact: true }).click();
    await page.getByText("登录", { exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto(`/watermark/editor?fresh=${randomUUID()}`);
    const firstPicker = page.waitForEvent("filechooser");
    await page.getByText("＋ 选择目标图", { exact: true }).click();
    await (
      await firstPicker
    ).setFiles({
      name: "author.png",
      mimeType: "image/png",
      buffer: await halves(600, 400, "#ff0000", "#0000ff"),
    });
    await page.getByRole("button", { name: "画笔", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "完成绘制", exact: true }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "画笔颜色 #FF6B6B", exact: true })
      .click();
    await draw(page, 0.25);
    await page.getByRole("button", { name: "模糊", exact: true }).click();
    await page
      .getByRole("slider", { name: "笔刷大小", exact: true })
      .fill("0.14");
    await draw(page, 0.65);
    await expect(page.getByRole("status")).toContainText("2 / 128");
    await page.getByRole("button", { name: "撤销笔画", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("1 / 128");
    await page.getByRole("button", { name: "重做笔画", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("2 / 128");
    const bounds = await page.getByTestId("paint-canvas").boundingBox();
    const footer = await page
      .getByRole("button", { name: "清空", exact: true })
      .boundingBox();
    expect(bounds!.y).toBeGreaterThan(0);
    expect(bounds!.y + bounds!.height).toBeLessThan(footer!.y);
    await page.screenshot({
      path: "test-results/mobile-paint-creator.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "完成绘制", exact: true }).click();
    await expect(page.getByTestId("paint-editor")).toHaveCount(0);
    // Editing an existing layer and cancelling must not mutate the saved command history.
    await page.getByRole("button", { name: "画笔", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("2 / 128");
    await page.getByRole("button", { name: "清空", exact: true }).click();
    await page.getByRole("button", { name: "取消绘制", exact: true }).click();
    await page.getByText("存流程", { exact: true }).click();
    await page.getByPlaceholder("流程名称（如：斜纹平铺·防盗款）").fill(title);
    const pendingSave = page.waitForResponse(
      (r) =>
        r.url().includes("/api/me/watermark/drafts/") &&
        r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "保存流程", exact: true }).click();
    const response = await pendingSave;
    expect(response.status()).toBe(200);
    const saved = await response.json();
    const paint = saved.recipe.doc.layers.find(
      (l: { content?: { kind: string } }) => l.content?.kind === "paint",
    );
    expect(paint.content.operations).toHaveLength(2);
    expect(
      paint.content.operations.map((o: { tool: string }) => o.tool),
    ).toEqual(["brush", "blur"]);
    expect(JSON.stringify(saved.recipe)).not.toContain("data:image");
    expect(JSON.stringify(saved.recipe)).not.toContain("wm-asset:");
    // Reload from the real API, then inspect persisted commands in the painter.
    await page.goto(`/watermark/editor?draftId=${saved.id}`);
    await page.getByText("图层", { exact: true }).click();
    await page.getByText("绘制层", { exact: true }).click();
    const replayPicker = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "画笔", exact: true }).click();
    await (
      await replayPicker
    ).setFiles({
      name: "replay.png",
      mimeType: "image/png",
      buffer: await halves(400, 600, "#00ff00", "#ffff00"),
    });
    await expect(page.getByRole("status")).toContainText("2 / 128");
    await page.getByRole("button", { name: "取消绘制", exact: true }).click();
    await page.goto(`/watermark/apply?draftId=${saved.id}`);
    const secondPicker = page.waitForEvent("filechooser");
    await page
      .getByText("选择你的图片，一键套用这套水印流程", { exact: true })
      .click();
    await (
      await secondPicker
    ).setFiles({
      name: "buyer.png",
      mimeType: "image/png",
      buffer: await halves(400, 600, "#00ff00", "#ffff00"),
    });
    await page.getByText("导出高清成品", { exact: true }).click();
    await expect(page).toHaveURL(/\/watermark\/renders$/);
    const downloadButton = page.getByRole("button", {
      name: `下载「${title}」成品`,
      exact: true,
    });
    await expect(downloadButton).toBeEnabled({ timeout: 30000 });
    const pendingDownload = page.waitForEvent("download");
    await downloadButton.click();
    const output = await pendingDownload;
    const bytes = await readFile((await output.path())!);
    const { data, info } = await sharp(bytes)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect({ width: info.width, height: info.height }).toEqual({
      width: 400,
      height: 600,
    });
    const pixel = (x: number, y: number) => [
      ...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3),
    ];
    expect(pixel(120, 150)).toEqual([255, 107, 107]);
    const blurred = pixel(199, 390);
    expect(blurred[0]).toBeGreaterThan(30);
    expect(blurred[0]).toBeLessThan(225);
    expect(blurred.slice(1)).toEqual([255, 0]);
    expect(pixel(199, 30)).toEqual([0, 255, 0]);
    await page.screenshot({
      path: "test-results/mobile-paint-render.png",
      fullPage: true,
    });
    expect(errors).toEqual([]);
  } finally {
    await account.cleanup();
  }
});
