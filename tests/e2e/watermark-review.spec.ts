import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reviewRecipe } from "../../services/api/src/testing/watermark-review-fixture";
import type { WatermarkReviewSummary } from "@lumio/shared";
const sharp = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
)("sharp") as typeof import("../../services/api/node_modules/sharp");

test("水印审核：私有多尺寸效果、退回后重新提交、审核重试与只读权限", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const account = await createProfileFixture("流程审核测试作者");
  const name = `审核-${randomUUID().slice(0, 8)}`;
  const api = "http://127.0.0.1:3412/api";
  try {
    const login = await context.request.post(`${api}/auth/login`, {
      data: { phone: account.user.phone, password: account.password },
    });
    expect(login.status()).toBe(201);
    const { accessToken } = await login.json();
    const headers = { authorization: `Bearer ${accessToken}` };
    const image = await sharp({
      create: {
        width: 48,
        height: 32,
        channels: 4,
        background: { r: 230, g: 40, b: 160, alpha: 0.6 },
      },
    })
      .png()
      .toBuffer();
    const materialId = randomUUID(),
      draftId = randomUUID();
    let review: WatermarkReviewSummary;
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const upload = await context.request.put(
      `${api}/me/watermark/materials/${materialId}`,
      {
        headers,
        multipart: {
          file: { name: "synthetic.png", mimeType: "image/png", buffer: image },
        },
      },
    );
    expect(upload.status(), await upload.text()).toBe(200);
    const recipe = reviewRecipe(`wm-asset:${materialId}`);
    // Explicit color fields permit decoded pixel checks without platform-specific font metrics.
    const template = recipe.doc.layers[1]!;
    recipe.doc.layers.push({
      ...template,
      id: "gradient",
      name: "双色渐变",
      content: { kind: "shape", shape: "rect", fill: "#000000" },
      transform: {
        ...template.transform,
        sizeRatio: 0.4,
        offset: { x: -0.2, y: -0.2 },
      },
      effects: [
        {
          type: "gradientFill",
          angle: 0,
          stops: [
            { offset: 0, color: "#ff0000" },
            { offset: 1, color: "#0000ff" },
          ],
        },
      ],
    });
    recipe.doc.layers.push({
      ...template,
      id: "pattern",
      name: "图案填充",
      content: { kind: "shape", shape: "circle", fill: "#000000" },
      transform: {
        ...template.transform,
        sizeRatio: 0.16,
        offset: { x: 0.3, y: -0.2 },
      },
      effects: [
        {
          type: "patternFill",
          assetRef: `wm-asset:${materialId}`,
          scaleRatio: 0.06,
        },
      ],
    });
    const base = recipe.doc.layers[0]!;
    recipe.doc.layers.push({
      ...base,
      id: "paint",
      name: "可重放绘制",
      locked: false,
      content: {
        kind: "paint",
        version: 1,
        baseLayerId: base.id,
        authoredWidth: 600,
        authoredHeight: 400,
        operations: [
          {
            kind: "stroke",
            tool: "brush",
            color: "#FF6B6B",
            sizeRatio: 0.04,
            alphaLock: false,
            points: [
              [0.2, 0.86],
              [0.8, 0.86],
            ],
          },
          {
            kind: "stroke",
            tool: "blur",
            color: "#000000",
            sizeRatio: 0.04,
            alphaLock: false,
            points: [
              [0.2, 0.7],
              [0.8, 0.7],
            ],
          },
        ],
      },
    });
    async function save(revision: number) {
      const saved = await context.request.put(
        `${api}/me/watermark/drafts/${draftId}`,
        {
          headers,
          data: {
            requestId: randomUUID(),
            revision,
            title: name,
            status: "draft",
            recipe,
          },
        },
      );
      expect(saved.status(), await saved.text()).toBe(200);
      const submitted = await context.request.post(
        `${api}/me/watermark/reviews`,
        {
          headers,
          data: {
            id: randomUUID(),
            draftId,
            draftRevision: revision + 1,
            description: "原创签名与渐变、图案；适配横竖图。",
          },
        },
      );
      expect(submitted.status(), await submitted.text()).toBe(201);
      review = await submitted.json();
    }
    await save(0);
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto("/review");
    await page
      .getByRole("row")
      .filter({ hasText: name })
      .getByRole("button", { name: "查看审核" })
      .click();
    const dialog = page.getByRole("dialog"),
      approve = dialog.getByRole("button", {
        name: "内容审核通过",
        exact: true,
      });
    await expect(approve).toBeEnabled();
    const previews = dialog.getByRole("img", { name: /^审核效果预览/ });
    await expect(previews).toHaveCount(4);
    for (const preview of await previews.all()) {
      const src = await preview.getAttribute("src");
      const { data, info } = await sharp(
        Buffer.from(src!.split(",")[1]!, "base64"),
      )
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect(Math.max(info.width, info.height)).toBe(640);
      let red = 0,
        blue = 0,
        magenta = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        if (data[i]! > 170 && data[i + 1]! < 35 && data[i + 2]! < 90) red++;
        if (data[i + 2]! > 170 && data[i + 1]! < 35 && data[i]! < 90) blue++;
        if (data[i]! > 130 && data[i + 2]! > 80 && data[i + 1]! < 110)
          magenta++;
      }
      expect(red).toBeGreaterThan(10);
      expect(blue).toBeGreaterThan(10);
      expect(magenta).toBeGreaterThan(10);
      const short = Math.min(info.width, info.height);
      const x = Math.round(info.width / 2 + short * 0.3),
        y = Math.round(info.height / 2 - short * 0.2);
      const i = (y * info.width + x) * info.channels;
      // This circle contains only pattern-fill pixels; another image cannot satisfy this assertion.
      expect(data[i]).toBeGreaterThan(145);
      expect(data[i + 1]).toBeLessThan(130);
      expect(data[i + 2]).toBeGreaterThan(110);
      const brush =
        (Math.round(info.height * 0.86) * info.width +
          Math.round(info.width * 0.5)) *
        info.channels;
      expect([...data.subarray(brush, brush + 3)]).toEqual([255, 107, 107]);
    }
    await dialog.getByRole("button", { name: "退回修改", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("请填写退回原因");
    await dialog
      .getByRole("textbox", { name: "审核意见", exact: true })
      .fill("请说明适用尺寸");
    await dialog.getByRole("button", { name: "退回修改", exact: true }).click();
    await expect(dialog).toContainText("已退回");
    const authorResult = await context.request.get(
      `${api}/me/watermark/reviews/${review!.id}`,
      { headers },
    );
    expect((await authorResult.json()).reason).toBe("请说明适用尺寸");
    await dialog.getByRole("button", { name: "关闭审核详情" }).click();
    await save(1);
    await page.getByRole("button", { name: "刷新审核列表" }).click();
    await page
      .getByRole("row")
      .filter({ hasText: name })
      .getByRole("button", { name: "查看审核" })
      .click();
    await expect(approve).toBeEnabled();
    const endpoint = `**/api/admin/watermark-reviews/${review!.id}/decision`;
    await page.route(endpoint, async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：审核响应丢失" }),
      });
    });
    await approve.click();
    await expect(dialog.getByRole("alert")).toContainText("审核响应丢失");
    await page.unroute(endpoint);
    await approve.click();
    await expect(dialog).toContainText("内容通过 · 待上架");
    await page.screenshot({
      path: "test-results/admin-watermark-review.png",
      fullPage: true,
    });
    const readOnly = await browser.newContext({ storageState: viewerState });
    try {
      const pendingRecipe = await context.request.put(
        `${api}/me/watermark/drafts/${draftId}`,
        {
          headers,
          data: {
            requestId: randomUUID(),
            revision: 2,
            title: name,
            status: "draft",
            recipe,
          },
        },
      );
      expect(pendingRecipe.status()).toBe(200);
      const pending = await context.request.post(
        `${api}/me/watermark/reviews`,
        {
          headers,
          data: {
            id: randomUUID(),
            draftId,
            draftRevision: 3,
            description: "只读审阅",
          },
        },
      );
      expect(pending.status()).toBe(201);
      const next = await pending.json();
      const viewer = await readOnly.newPage();
      await viewer.goto("http://127.0.0.1:3412/review");
      await viewer
        .getByRole("row")
        .filter({ hasText: name })
        .getByRole("button", { name: "查看审核" })
        .click();
      await expect(
        viewer.getByRole("img", { name: /^审核效果预览/ }),
      ).toHaveCount(4);
      await expect(
        viewer.getByRole("button", { name: "内容审核通过", exact: true }),
      ).toBeDisabled();
      expect(
        (
          await readOnly.request.put(
            `${api}/admin/watermark-reviews/${next.id}/decision`,
            {
              headers: { origin: "http://127.0.0.1:3412" },
              data: {
                requestId: randomUUID(),
                revision: 1,
                outcome: "approved",
                reason: "",
              },
            },
          )
        ).status(),
      ).toBe(403);
    } finally {
      await readOnly.close();
    }
    expect(errors).toEqual([]);
  } finally {
    await account.cleanup();
  }
});
