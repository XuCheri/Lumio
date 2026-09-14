import { randomUUID } from "node:crypto";
import {
  expect,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import type { HomeAdImageView } from "@lumio/shared";
import { test } from "./fixtures";
import { artworkImageFixture } from "../../services/api/src/testing/artwork-image-fixture";

test.use({ actionTimeout: 15_000 });

const adminOrigin = "http://127.0.0.1:3412";
const apiOrigin = "http://127.0.0.1:3411";
const uploadPattern = "**/api/admin/home-ads/*/images";
const headers = { origin: adminOrigin };
const isUpload = (request: Request) =>
  request.method() === "POST" &&
  /\/api\/admin\/home-ads\/[^/]+\/images$/.test(
    new URL(request.url()).pathname,
  );

function multipartUpload(request: Request) {
  const body = request.postDataBuffer();
  expect(body).not.toBeNull();
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(
    request.headers()["content-type"]!,
  )!;
  expect(boundary).not.toBeNull();
  const text = body!.toString("latin1");
  const requestId = /name="requestId"\r\n\r\n([^\r]+)\r\n/.exec(text)?.[1];
  expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
  const fileHeader = body!.indexOf(Buffer.from('name="file";'));
  expect(fileHeader).toBeGreaterThan(0);
  const start = body!.indexOf(Buffer.from("\r\n\r\n"), fileHeader) + 4;
  const end = body!.indexOf(
    Buffer.from(`\r\n--${boundary[1] ?? boundary[2]}`),
    start,
  );
  expect(end).toBeGreaterThan(start);
  return { requestId, file: body!.subarray(start, end) };
}

async function expectPreview(dialog: Locator, receipt: HomeAdImageView) {
  const image = dialog.getByRole("img", { name: "广告图片预览", exact: true });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => ({
        ready: element.complete && element.naturalWidth > 0,
        width: element.naturalWidth,
        height: element.naturalHeight,
        url: element.currentSrc,
      })),
    )
    .toEqual({
      ready: true,
      width: receipt.width,
      height: receipt.height,
      url: new URL(receipt.previewUrl, adminOrigin).href,
    });
  await image.evaluate((element: HTMLImageElement) => element.decode());
  await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
    receipt.imageUrl,
  );
}

async function setStatus(page: Page, value: "已上架" | "已下架") {
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "广告状态", exact: true })
    .press("Enter");
  await page.getByTitle(value, { exact: true }).last().click();
}

async function selectUploaded(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
) {
  const response = page.waitForResponse((response) =>
    isUpload(response.request()),
  );
  await page
    .getByRole("dialog")
    .getByLabel("选择广告图片", { exact: true })
    .setInputFiles(file);
  const uploaded = await response;
  expect(uploaded.status(), await uploaded.text()).toBe(201);
  return (await uploaded.json()) as HomeAdImageView;
}

test("广告图片：真实上传、响应丢失及错配重试、草稿预览、发布换图和 viewer 权限", async ({
  page,
  context,
  browser,
  viewerState,
}) => {
  const title = `图片广告-${randomUUID().slice(0, 8)}`;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const anonymous = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const viewer = await browser.newContext({ storageState: viewerState });
  try {
    await page.goto("/ops");
    await page.getByRole("button", { name: "新建广告", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("广告标题", { exact: true }).fill(title);
    const previousUrl = "https://example.test/previous-ad.jpg";
    await dialog.getByLabel("图片地址", { exact: true }).fill(previousUrl);
    const file = {
      name: "广告首图.png",
      mimeType: "image/png",
      buffer: await artworkImageFixture(192),
    };
    let first: HomeAdImageView | undefined;
    let firstRequest: ReturnType<typeof multipartUpload> | undefined;
    await page.route(uploadPattern, async (route) => {
      if (!isUpload(route.request())) return route.continue();
      firstRequest = multipartUpload(route.request());
      const response = await route.fetch();
      expect(response.status(), await response.text()).toBe(201);
      first = (await response.json()) as HomeAdImageView;
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ message: "测试：上传成功响应丢失" }),
      });
    });
    await dialog
      .getByLabel("选择广告图片", { exact: true })
      .setInputFiles(file);
    await expect(dialog.getByRole("alert")).toContainText("上传成功响应丢失");
    await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
      previousUrl,
    );
    expect(firstRequest?.file.equals(file.buffer)).toBe(true);
    await page.unroute(uploadPattern);
    // Chromium omits file bodies on ordinary completed network requests.
    // Observe the paused request before continuing it unchanged to the API.
    let replayRequest: ReturnType<typeof multipartUpload> | undefined;
    await page.route(uploadPattern, async (route) => {
      if (isUpload(route.request()))
        replayRequest = multipartUpload(route.request());
      await route.continue();
    });
    const replay = page.waitForResponse((response) =>
      isUpload(response.request()),
    );
    await dialog.getByRole("button", { name: "重试上传", exact: true }).click();
    const replayResponse = await replay;
    expect(replayResponse.status()).toBe(201);
    const retried = (await replayResponse.json()) as HomeAdImageView;
    expect(replayRequest!.requestId).toBe(firstRequest!.requestId);
    expect(replayRequest!.file.equals(file.buffer)).toBe(true);
    expect(retried).toEqual(first);
    await page.unroute(uploadPattern);
    await expectPreview(dialog, retried);
    const privateImage = await context.request.get(retried.previewUrl);
    expect(privateImage.status()).toBe(200);
    expect(privateImage.headers()["content-type"]).toContain("image/webp");
    expect(privateImage.headers()["cache-control"]).toContain("no-store");
    expect(
      (await anonymous.request.get(apiOrigin + retried.imageUrl)).status(),
    ).toBe(404);
    await dialog.getByRole("button", { name: "保存草稿", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const row = page.getByRole("row").filter({ hasText: title });
    await expect(row).toContainText("草稿");
    expect(
      (await anonymous.request.get(apiOrigin + retried.imageUrl)).status(),
    ).toBe(404);
    await row.getByRole("button", { name: /^编\s*辑$/ }).click();
    await expectPreview(dialog, retried);
    await setStatus(page, "已上架");
    await dialog.getByRole("button", { name: "保存广告", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("展示中");
    const publicImage = await anonymous.request.get(
      apiOrigin + retried.imageUrl,
    );
    expect(publicImage.status()).toBe(200);
    expect((await publicImage.body()).equals(await privateImage.body())).toBe(
      true,
    );
    await row.getByRole("button", { name: /^编\s*辑$/ }).click();
    const replacementFile = {
      name: "广告新图.png",
      mimeType: "image/png",
      buffer: await artworkImageFixture(128),
    };
    let second: HomeAdImageView | undefined;
    let replacementRequest: ReturnType<typeof multipartUpload> | undefined;
    await page.route(uploadPattern, async (route) => {
      if (!isUpload(route.request())) return route.continue();
      replacementRequest = multipartUpload(route.request());
      const response = await route.fetch();
      expect(response.status(), await response.text()).toBe(201);
      second = (await response.json()) as HomeAdImageView;
      // A structurally valid receipt from another real upload of this ad must
      // not be accepted as the response to the currently selected file.
      expect(second.adId).toBe(retried.adId);
      expect(second.id).not.toBe(retried.id);
      await route.fulfill({ response, json: retried });
    });
    await dialog
      .getByLabel("选择广告图片", { exact: true })
      .setInputFiles(replacementFile);
    await expect(dialog.getByRole("alert")).toContainText(
      "上传结果暂未确认，请重试",
    );
    await expectPreview(dialog, retried);
    expect(replacementRequest!.file.equals(replacementFile.buffer)).toBe(true);
    await page.unroute(uploadPattern);
    let correctRequest: ReturnType<typeof multipartUpload> | undefined;
    await page.route(uploadPattern, async (route) => {
      if (isUpload(route.request()))
        correctRequest = multipartUpload(route.request());
      await route.continue();
    });
    const correctReplay = page.waitForResponse((response) =>
      isUpload(response.request()),
    );
    await dialog.getByRole("button", { name: "重试上传", exact: true }).click();
    const correctResponse = await correctReplay;
    expect(correctResponse.status()).toBe(201);
    const corrected = (await correctResponse.json()) as HomeAdImageView;
    expect(correctRequest!.requestId).toBe(replacementRequest!.requestId);
    expect(correctRequest!.file.equals(replacementFile.buffer)).toBe(true);
    expect(corrected).toEqual(second);
    await page.unroute(uploadPattern);
    await expectPreview(dialog, corrected);
    // Upload alone must not change the publicly visible image.
    expect(
      (await anonymous.request.get(apiOrigin + retried.imageUrl)).status(),
    ).toBe(200);
    expect(
      (await anonymous.request.get(apiOrigin + corrected.imageUrl)).status(),
    ).toBe(404);
    await dialog.getByRole("button", { name: "保存广告", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(
      (await anonymous.request.get(apiOrigin + retried.imageUrl)).status(),
    ).toBe(404);
    expect(
      (await anonymous.request.get(apiOrigin + corrected.imageUrl)).status(),
    ).toBe(200);

    const read = await viewer.newPage();
    read.on("pageerror", (error) => errors.push(error.message));
    await read.goto(adminOrigin + "/ops");
    await read
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: /^查\s*看$/ })
      .click();
    const readDialog = read.getByRole("dialog");
    await expect(
      readDialog.getByLabel("选择广告图片", { exact: true }),
    ).toHaveCount(0);
    await expect(
      readDialog.getByRole("button", { name: "重试上传", exact: true }),
    ).toHaveCount(0);
    await expect(
      readDialog.getByLabel("图片地址", { exact: true }),
    ).toBeDisabled();
    await expectPreview(readDialog, corrected);
    const denied = await viewer.request.post(
      `${adminOrigin}/api/admin/home-ads/${corrected.adId}/images`,
      {
        headers,
        multipart: {
          requestId: randomUUID(),
          file: {
            name: file.name,
            mimeType: file.mimeType,
            buffer: file.buffer,
          },
        },
      },
    );
    expect(denied.status()).toBe(403);
    expect(
      (
        await anonymous.request.get(adminOrigin + corrected.previewUrl)
      ).status(),
    ).toBe(401);
    await row.getByRole("button", { name: /^编\s*辑$/ }).click();
    await setStatus(page, "已下架");
    await dialog.getByRole("button", { name: "保存广告", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("已下架");
    expect(
      (await anonymous.request.get(apiOrigin + corrected.imageUrl)).status(),
    ).toBe(404);
    expect(
      (await viewer.request.get(adminOrigin + corrected.previewUrl)).status(),
    ).toBe(200);
    await page.screenshot({
      path: "test-results/home-ads-images.png",
      fullPage: true,
      animations: "disabled",
    });
    expect(errors).toEqual([]);
  } finally {
    await page.unroute(uploadPattern);
    await anonymous.close();
    await viewer.close();
  }
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function holdNextUpload(page: Page) {
  const result = deferred<HomeAdImageView>();
  const release = deferred<void>();
  const finished = deferred<void>();
  let holding = false;
  await page.route(uploadPattern, async (route) => {
    if (!isUpload(route.request()) || holding) return route.continue();
    holding = true;
    try {
      const response = await route.fetch();
      expect(response.status(), await response.text()).toBe(201);
      result.resolve((await response.json()) as HomeAdImageView);
      await release.promise;
      const delivered = page.waitForEvent(
        "requestfinished",
        (request) => request === route.request(),
      );
      await route.fulfill({ response });
      await delivered;
    } finally {
      finished.resolve();
    }
  });
  return {
    result: result.promise,
    release: async () => {
      release.resolve();
      if (holding) await finished.promise;
      await page.unroute(uploadPattern);
      // Let the delivered JSON continuation and React's next commit run before
      // asserting that it did not overwrite the current editor.
      await page.evaluate(
        () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
      );
    },
  };
}

test("广告图片：无效文件不发送、上传中禁保存，新选图片及关闭另开隔离迟到响应", async ({
  page,
  context,
}) => {
  const prefix = `隔离广告-${randomUUID().slice(0, 8)}`;
  const ids = [randomUUID(), randomUUID()];
  const previousUrl = "https://example.test/original-ad.jpg";
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Deliver real API responses even after the editor cancels its request. This
  // models a transport that cannot cancel a completed upload and exercises the
  // response-isolation guards rather than relying on fetch abortion alone.
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const address =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (
        init?.method === "POST" &&
        /\/api\/admin\/home-ads\/[^/]+\/images$/.test(
          new URL(address, location.href).pathname,
        )
      ) {
        return originalFetch(input, { ...init, signal: undefined });
      }
      return originalFetch(input, init);
    };
  });
  for (const [index, id] of ids.entries()) {
    const created = await context.request.post("/api/admin/home-ads", {
      headers,
      data: {
        id,
        title: `${prefix}-${index}`,
        subtitle: "",
        imageUrl: previousUrl,
        placement: "hero",
        sortOrder: 0,
        targetKind: "none",
        targetId: null,
        startsAt: null,
        endsAt: null,
      },
    });
    expect(created.status(), await created.text()).toBe(201);
  }
  await page.goto("/ops");
  await page.getByLabel("搜索首页广告", { exact: true }).fill(prefix);
  await page.getByLabel("搜索首页广告", { exact: true }).press("Enter");
  const firstRow = page.getByRole("row").filter({ hasText: `${prefix}-0` });
  const secondRow = page.getByRole("row").filter({ hasText: `${prefix}-1` });
  await firstRow.getByRole("button", { name: /^编\s*辑$/ }).click();
  const dialog = page.getByRole("dialog");
  const selection = dialog.getByLabel("选择广告图片", { exact: true });
  let sent = 0;
  page.on("request", (request) => {
    if (isUpload(request)) sent += 1;
  });
  await selection.setInputFiles({
    name: "不支持.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("GIF89a"),
  });
  await expect(dialog.getByRole("alert")).toContainText("PNG、JPEG 或 WebP");
  expect(sent).toBe(0);
  await selection.setInputFiles({
    name: "过大.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(8 * 1024 * 1024 + 1),
  });
  await expect(dialog.getByRole("alert")).toContainText("不超过 8 MB");
  expect(sent).toBe(0);
  await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
    previousUrl,
  );

  const held = await holdNextUpload(page);
  let released = false;
  try {
    await selection.setInputFiles({
      name: "先选慢图.png",
      mimeType: "image/png",
      buffer: await artworkImageFixture(180),
    });
    const late = await held.result;
    await expect(dialog.getByRole("alert")).toContainText("正在上传图片");
    await expect(
      dialog.getByRole("button", { name: "保存广告", exact: true }),
    ).toBeDisabled();
    await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
      previousUrl,
    );
    const latest = await selectUploaded(page, {
      name: "后选快图.png",
      mimeType: "image/png",
      buffer: await artworkImageFixture(120),
    });
    expect(latest.id).not.toBe(late.id);
    expect(latest.adId).toBe(ids[0]);
    await expectPreview(dialog, latest);
    await held.release();
    released = true;
    await expectPreview(dialog, latest);
    await expect(
      dialog.getByRole("button", { name: "保存广告", exact: true }),
    ).toBeEnabled();
  } finally {
    if (!released) await held.release();
  }
  const afterClose = await holdNextUpload(page);
  released = false;
  try {
    await selection.setInputFiles({
      name: "关闭前上传.png",
      mimeType: "image/png",
      buffer: await artworkImageFixture(100),
    });
    const late = await afterClose.result;
    expect(late.adId).toBe(ids[0]);
    await dialog.getByRole("button", { name: /^关\s*闭$/ }).click();
    await expect(dialog).toHaveCount(0);
    await secondRow.getByRole("button", { name: /^编\s*辑$/ }).click();
    await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
      previousUrl,
    );
    const current = await selectUploaded(page, {
      name: "另一广告图片.png",
      mimeType: "image/png",
      buffer: await artworkImageFixture(72),
    });
    expect(current.adId).toBe(ids[1]);
    await expectPreview(dialog, current);
    await afterClose.release();
    released = true;
    await expect(dialog.getByLabel("广告标题", { exact: true })).toHaveValue(
      `${prefix}-1`,
    );
    await expectPreview(dialog, current);
    await dialog.getByRole("button", { name: /^关\s*闭$/ }).click();
    await firstRow.getByRole("button", { name: /^编\s*辑$/ }).click();
    await expect(dialog.getByLabel("图片地址", { exact: true })).toHaveValue(
      previousUrl,
    );
    expect(
      (
        await (
          await context.request.get(`/api/admin/home-ads/${ids[0]}`)
        ).json()
      ).imageUrl,
    ).toBe(previousUrl);
    expect(errors).toEqual([]);
  } finally {
    if (!released) await afterClose.release();
  }
});
