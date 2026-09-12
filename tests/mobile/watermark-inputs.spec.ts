import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

const sharp = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
)("sharp") as typeof import("../../services/api/node_modules/sharp");
const png = (color: string, width = 48, height = 32) =>
  sharp({ create: { width, height, channels: 4, background: color } })
    .png()
    .toBuffer();

test("创作者配置固定署名和必填文字/LOGO：重新打开、真实接口拒绝缺项、云端 PNG 使用替换图", async ({
  page,
}) => {
  test.setTimeout(120000);
  await reservePasswordLogins(1);
  const account = await createProfileFixture("替换项作者");
  const title = `替换项-${randomUUID().slice(0, 8)}`;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("/login");
    await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
    await page.getByPlaceholder("请输入密码").fill(account.password);
    await page.getByText("我已阅读并同意", { exact: true }).click();
    await page.getByText("登录", { exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto(`/watermark/editor?kind=text&fresh=${randomUUID()}`);
    await page.getByPlaceholder("输入文字").fill("固定作者署名");
    await page
      .getByText("文字", { exact: true })
      .and(page.locator(":visible"))
      .last()
      .click();
    await page.getByPlaceholder("输入文字").fill("替换署名示例");
    const originalPicker = page.waitForEvent("filechooser");
    await page
      .getByText("图片", { exact: true })
      .and(page.locator(":visible"))
      .click();
    await (
      await originalPicker
    ).setFiles({
      name: "作者红色标志.png",
      mimeType: "image/png",
      buffer: await png("#ff0000"),
    });
    await page
      .getByText("存流程", { exact: true })
      .and(page.locator(":visible"))
      .click();
    await page.getByPlaceholder("流程名称（如：斜纹平铺·防盗款）").fill(title);
    const textChoices = page.getByRole("checkbox", {
      name: "允许替换 文字",
      exact: true,
    });
    await textChoices.nth(0).click();
    await page.getByLabel("替换项名称 文字", { exact: true }).fill("你的署名");
    await page
      .getByRole("checkbox", { name: "必须填写 文字", exact: true })
      .click();
    await page
      .getByRole("checkbox", { name: "允许替换 图片", exact: true })
      .click();
    await page.getByLabel("替换项名称 图片", { exact: true }).fill("你的标志");
    await page
      .getByRole("checkbox", { name: "必须填写 图片", exact: true })
      .click();
    await page.screenshot({
      path: "test-results/mobile-flow-input-settings.png",
      fullPage: true,
    });
    const savedResponse = page.waitForResponse(
      (r) =>
        r.url().includes("/api/me/watermark/drafts/") &&
        r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "保存流程", exact: true }).click();
    const response = await savedResponse;
    expect(response.status()).toBe(200);
    const saved = await response.json();
    const textSlot = saved.recipe.slots.find(
      (s: { kind: string }) => s.kind === "text",
    );
    const logoSlot = saved.recipe.slots.find(
      (s: { kind: string }) => s.kind === "logoImage",
    );
    expect(textSlot).toMatchObject({ label: "你的署名", required: true });
    expect(logoSlot).toMatchObject({ label: "你的标志", required: true });
    expect(textSlot.default).toBeUndefined();
    expect(logoSlot.default).toBeUndefined();
    expect(
      saved.recipe.doc.layers.find(
        (l: { content?: { text?: string } }) =>
          l.content?.text === "固定作者署名",
      ).content.textSlotId,
    ).toBeUndefined();

    await page.goto(`/watermark/editor?draftId=${saved.id}`);
    await page
      .getByText("存流程", { exact: true })
      .and(page.locator(":visible"))
      .click();
    await expect(textChoices.nth(0)).not.toBeChecked();
    await expect(textChoices.nth(1)).toBeChecked();
    await expect(
      page.getByLabel("替换项名称 文字", { exact: true }),
    ).toHaveValue("你的署名");
    await expect(
      page.getByRole("checkbox", { name: "必须填写 图片", exact: true }),
    ).toBeChecked();
    const again = page.waitForResponse(
      (r) =>
        r.url().includes("/api/me/watermark/drafts/") &&
        r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "保存流程", exact: true }).click();
    const resaved = await (await again).json();
    expect(resaved.recipe.slots).toEqual(saved.recipe.slots);

    await page.goto(`/watermark/apply?draftId=${saved.id}`);
    await expect(page.getByLabel("你的署名", { exact: true })).toBeVisible();
    await expect(page.getByLabel("固定作者署名", { exact: true })).toHaveCount(
      0,
    );
    const targetPicker = page.waitForEvent("filechooser");
    await page
      .getByText("选择你的图片，一键套用这套水印流程", { exact: true })
      .click();
    await (
      await targetPicker
    ).setFiles({
      name: "目标.png",
      mimeType: "image/png",
      buffer: await png("#222222", 160, 240),
    });
    const exportButton = page.getByRole("button", {
      name: "导出高清成品",
      exact: true,
    });
    await expect(exportButton).toBeDisabled();
    const replacementPicker = page.waitForEvent("filechooser");
    await page
      .getByRole("button", { name: "选择你的标志", exact: true })
      .click();
    await (
      await replacementPicker
    ).setFiles({
      name: "绿色替换.png",
      mimeType: "image/png",
      buffer: await png("#00ff00"),
    });
    await page.getByLabel("你的署名", { exact: true }).fill("   ");
    await expect(exportButton).toBeDisabled();
    await page.getByLabel("你的署名", { exact: true }).fill("我的署名");
    await expect(exportButton).toBeEnabled();
    const submitted = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/me/watermark/renders") &&
        r.request().method() === "POST",
    );
    await exportButton.click();
    const renderResponse = await submitted;
    expect(renderResponse.status()).toBe(201);
    const renderBody = renderResponse.request().postDataJSON();
    const authorization = renderResponse.request().headers().authorization;
    for (const value of ["", " \n "]) {
      const rejected = await page.request.post("/api/me/watermark/renders", {
        headers: { authorization },
        data: {
          ...renderBody,
          id: randomUUID(),
          slotValues: { ...renderBody.slotValues, [textSlot.id]: value },
        },
      });
      expect(rejected.status()).toBe(400);
      expect((await rejected.json()).message).toContain("你的署名");
    }
    const downloadButton = page.getByRole("button", {
      name: `下载「${title}」成品`,
      exact: true,
    });
    await expect(downloadButton).toBeEnabled({ timeout: 30000 });
    const download = page.waitForEvent("download");
    await downloadButton.click();
    const bytes = await readFile((await (await download).path())!);
    const { data, info } = await sharp(bytes)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([160, 240]);
    let green = 0,
      red = 0;
    for (let i = 0; i < data.length; i += 3) {
      if (data[i] < 20 && data[i + 1] > 230 && data[i + 2] < 20) green++;
      if (data[i] > 230 && data[i + 1] < 20 && data[i + 2] < 20) red++;
    }
    expect(green).toBeGreaterThan(1000);
    expect(red).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await account.cleanup();
  }
});
