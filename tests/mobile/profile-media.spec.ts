import {
  expect,
  test as base,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import type { ProfileAvatarView } from "@lumio/shared";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { artworkImageFixture } from "../../services/api/src/testing/artwork-image-fixture";
import { reservePasswordLogins } from "./login-pacing";

type Account = Awaited<ReturnType<typeof createProfileFixture>>;
const test = base.extend<{ accounts: [Account, Account] }>({
  accounts: async ({}, use) => {
    await reservePasswordLogins(2);
    const a = await createProfileFixture("头像旅人甲");
    try {
      const b = await createProfileFixture("头像旅人乙");
      try {
        await use([a, b]);
      } finally {
        await b.cleanup();
      }
    } finally {
      await a.cleanup();
    }
  },
});
test.setTimeout(90_000);
const uploadPattern = "**/api/auth/me/avatars";
const isUpload = (request: Request) =>
  request.method() === "POST" &&
  new URL(request.url()).pathname === "/api/auth/me/avatars";
const imageFile = async (size = 192) => ({
  name: `avatar-${size}.png`,
  mimeType: "image/png",
  buffer: await artworkImageFixture(size),
});
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((yes) => {
    resolve = yes;
  });
  return { resolve, promise };
}
async function submitLogin(page: Page, account: Account) {
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByText("登录", { exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}
async function enter(page: Page, account: Account) {
  await page.goto("/login");
  await submitLogin(page, account);
  await page.goto("/profile");
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "昵称", exact: true }),
  ).toHaveValue((await account.readUser()).nickname);
}
async function choose(page: Page, file: Awaited<ReturnType<typeof imageFile>>) {
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "更换头像", exact: true }).click();
  await (await picker).setFiles(file);
}
async function upload(page: Page, file: Awaited<ReturnType<typeof imageFile>>) {
  const response = page.waitForResponse((r) => isUpload(r.request()));
  await choose(page, file);
  const received = await response;
  expect(received.status(), await received.text()).toBe(201);
  const view = (await received.json()) as ProfileAvatarView;
  await expect(
    page.getByText("新头像将在保存后生效", { exact: true }),
  ).toBeVisible();
  await readImage(
    page.getByRole("img", { name: "头像预览", exact: true }),
    true,
  );
  return view;
}
async function readImage(locator: Locator, privatePreview = false) {
  await expect(locator).toBeVisible();
  await expect
    .poll(() =>
      locator.evaluate((element) => {
        const image =
          element instanceof HTMLImageElement
            ? element
            : element.querySelector("img");
        return (
          image?.complete &&
          image.naturalWidth === 512 &&
          image.naturalHeight === 512
        );
      }),
    )
    .toBe(true);
  const src = await locator.evaluate(async (element) => {
    const image = (
      element instanceof HTMLImageElement
        ? element
        : element.querySelector("img")
    )!;
    await image.decode();
    return image.currentSrc;
  });
  if (privatePreview) expect(src).toMatch(/^data:image\/webp;base64,/);
  return src;
}
async function save(page: Page) {
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" &&
      new URL(r.url()).pathname === "/api/auth/me",
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page).toHaveURL(/\/profile$/);
}
function multipart(request: Request) {
  // File bodies must be captured while the request is paused in a route.
  const body = request.postDataBuffer();
  expect(body).not.toBeNull();
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(
    request.headers()["content-type"]!,
  )!;
  const requestId = /name="requestId"\r\n\r\n([^\r]+)\r\n/.exec(
    body!.toString("latin1"),
  )?.[1];
  expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
  const header = body!.indexOf(Buffer.from('name="file";'));
  const start = body!.indexOf(Buffer.from("\r\n\r\n"), header) + 4;
  const end = body!.indexOf(
    Buffer.from(`\r\n--${boundary[1] ?? boundary[2]}`),
    start,
  );
  expect(header).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return { requestId, file: body!.subarray(start, end) };
}

test("头像真实上传仅暂存，保存跨浏览器生效，取消与移除不会提前发布", async ({
  page,
  accounts: [a],
  browser,
}) => {
  await enter(page, a);
  await expect(page.getByLabel("默认头像", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("img", { name: "头像预览", exact: true }),
  ).toHaveCount(0);
  const file = await imageFile();
  const abandoned = await upload(page, file);
  expect((await a.readUser()).avatarUrl).toBeNull();
  expect((await page.request.get(abandoned.avatarUrl)).status()).toBe(404);
  expect((await page.request.get(abandoned.previewUrl)).status()).toBe(401);
  await page.getByRole("button", { name: "返回个人中心", exact: true }).click();
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await expect(page.getByLabel("默认头像", { exact: true })).toBeVisible();
  const first = await upload(page, file);
  expect(first.id).not.toBe(abandoned.id);
  const firstPixels = await readImage(
    page.getByRole("img", { name: "头像预览", exact: true }),
    true,
  );
  await save(page);
  expect((await a.readUser()).avatarUrl).toBe(first.avatarUrl);
  expect(
    await readImage(page.getByRole("img", { name: "个人头像", exact: true })),
  ).toBe(new URL(first.avatarUrl, page.url()).href);
  const publicImage = await page.request.get(first.avatarUrl);
  expect(publicImage.status()).toBe(200);
  expect(publicImage.headers()["cache-control"]).toContain("no-store");
  expect(
    (await publicImage.body()).equals(
      Buffer.from(firstPixels.split(",")[1]!, "base64"),
    ),
  ).toBe(true);
  expect((await page.request.get(abandoned.avatarUrl)).status()).toBe(404);
  const otherContext = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  try {
    const otherPage = await otherContext.newPage();
    await enter(otherPage, a);
    expect(
      await readImage(
        otherPage.getByRole("img", { name: "头像预览", exact: true }),
      ),
    ).toBe(new URL(first.avatarUrl, page.url()).href);
  } finally {
    await otherContext.close();
  }
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  const next = await upload(page, await imageFile(128));
  expect((await page.request.get(next.avatarUrl)).status()).toBe(404);
  expect((await page.request.get(first.avatarUrl)).status()).toBe(200);
  await save(page);
  expect((await page.request.get(first.avatarUrl)).status()).toBe(404);
  expect((await page.request.get(next.avatarUrl)).status()).toBe(200);
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await page.getByRole("button", { name: "移除头像", exact: true }).click();
  await expect(page.getByLabel("默认头像", { exact: true })).toBeVisible();
  expect((await a.readUser()).avatarUrl).toBe(next.avatarUrl);
  await page.getByRole("button", { name: "返回个人中心", exact: true }).click();
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  await readImage(page.getByRole("img", { name: "头像预览", exact: true }));
  await page.getByRole("button", { name: "移除头像", exact: true }).click();
  await save(page);
  expect((await a.readUser()).avatarUrl).toBeNull();
  expect((await page.request.get(next.avatarUrl)).status()).toBe(404);
  await page.reload();
  await expect(
    page.getByRole("img", { name: "个人头像", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/profile-avatar-lifecycle.png",
    fullPage: true,
  });
});

test("头像响应丢失和错配均保留原图，同编号同字节重试真实API；失败可取消", async ({
  page,
  accounts: [a],
}) => {
  await enter(page, a);
  const file = await imageFile();
  await page.route(uploadPattern, (route) => route.abort("failed"));
  await choose(page, file);
  await expect(page.getByRole("alert")).toContainText("网络连接失败");
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "取消本次上传", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toBeEnabled();
  await expect(page.getByLabel("默认头像", { exact: true })).toBeVisible();
  await page.unroute(uploadPattern);
  const original = await upload(page, file);
  await save(page);
  await page.getByRole("button", { name: "编辑资料", exact: true }).click();
  const previous = await readImage(
    page.getByRole("img", { name: "头像预览", exact: true }),
  );
  let first: ProfileAvatarView | undefined;
  let firstRequest: ReturnType<typeof multipart> | undefined;
  await page.route(uploadPattern, async (route) => {
    firstRequest = multipart(route.request());
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    first = (await response.json()) as ProfileAvatarView;
    await route.fulfill({
      status: 502,
      json: { message: "测试：头像上传成功响应丢失" },
    });
  });
  await choose(page, await imageFile(160));
  await expect(page.getByRole("alert")).toContainText("上传成功响应丢失");
  expect(
    await readImage(page.getByRole("img", { name: "头像预览", exact: true })),
  ).toBe(previous);
  expect((await a.readUser()).avatarUrl).toBe(original.avatarUrl);
  expect((await page.request.get(first!.avatarUrl)).status()).toBe(404);
  await page.unroute(uploadPattern);
  let replay: ReturnType<typeof multipart> | undefined;
  await page.route(uploadPattern, async (route) => {
    replay = multipart(route.request());
    await route.continue();
  });
  const retried = page.waitForResponse((response) =>
    isUpload(response.request()),
  );
  await page.getByRole("button", { name: "重试上传头像", exact: true }).click();
  expect((await retried).status()).toBe(201);
  await expect(
    page.getByText("新头像将在保存后生效", { exact: true }),
  ).toBeVisible();
  expect(replay!.requestId).toBe(firstRequest!.requestId);
  expect(replay!.file.equals(firstRequest!.file)).toBe(true);
  await page.unroute(uploadPattern);
  const stagedPreview = await readImage(
    page.getByRole("img", { name: "头像预览", exact: true }),
    true,
  );
  let second: ProfileAvatarView | undefined;
  let secondRequest: ReturnType<typeof multipart> | undefined;
  await page.route(uploadPattern, async (route) => {
    secondRequest = multipart(route.request());
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    second = (await response.json()) as ProfileAvatarView;
    await route.fulfill({ response, json: original });
  });
  await choose(page, await imageFile(144));
  await expect(page.getByRole("alert")).toContainText("头像上传结果无法确认");
  expect(
    await readImage(
      page.getByRole("img", { name: "头像预览", exact: true }),
      true,
    ),
  ).toBe(stagedPreview);
  expect(second!.id).not.toBe(first!.id);
  await page.unroute(uploadPattern);
  let correct: ReturnType<typeof multipart> | undefined;
  await page.route(uploadPattern, async (route) => {
    correct = multipart(route.request());
    await route.continue();
  });
  const response = page.waitForResponse((r) => isUpload(r.request()));
  await page.getByRole("button", { name: "重试上传头像", exact: true }).click();
  const received = await response;
  expect(received.status()).toBe(201);
  expect(await received.json()).toEqual(second);
  await expect(
    page.getByText("新头像将在保存后生效", { exact: true }),
  ).toBeVisible();
  expect(correct!.requestId).toBe(secondRequest!.requestId);
  expect(correct!.file.equals(secondRequest!.file)).toBe(true);
  expect(
    await readImage(
      page.getByRole("img", { name: "头像预览", exact: true }),
      true,
    ),
  ).not.toBe(stagedPreview);
  await page.unroute(uploadPattern);
  await page.screenshot({
    path: "test-results/profile-avatar-retry.png",
    fullPage: true,
  });
  await save(page);
  expect((await a.readUser()).avatarUrl).toBe(second!.avatarUrl);
  expect((await page.request.get(first!.avatarUrl)).status()).toBe(404);
});

test("取消上传和离开切账号后，迟到结果不会写入新草稿或发布头像", async ({
  page,
  accounts: [a, b],
}) => {
  await enter(page, a);
  const file = await imageFile();
  const started = deferred(),
    release = deferred(),
    finished = deferred();
  let abandoned: ProfileAvatarView | undefined;
  await page.route(uploadPattern, async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    abandoned = (await response.json()) as ProfileAvatarView;
    started.resolve();
    await release.promise;
    try {
      await route.fulfill({ response });
    } finally {
      finished.resolve();
    }
  });
  try {
    await choose(page, file);
    await started.promise;
    await expect(
      page.getByRole("button", { name: "保存", exact: true }),
    ).toBeDisabled();
    await page
      .getByRole("button", { name: "取消本次上传", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "保存", exact: true }),
    ).toBeEnabled();
    await page
      .getByRole("textbox", { name: "个性签名", exact: true })
      .fill("取消后保留的签名草稿");
    release.resolve();
    await finished.promise;
    await expect(page.getByLabel("默认头像", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "个性签名", exact: true }),
    ).toHaveValue("取消后保留的签名草稿");
    expect((await a.readUser()).avatarUrl).toBeNull();
    expect((await page.request.get(abandoned!.avatarUrl)).status()).toBe(404);
  } finally {
    release.resolve();
    await page.unroute(uploadPattern);
  }

  const pending = deferred(),
    releaseAccount = deferred(),
    finishedAccount = deferred();
  let accountUpload: ProfileAvatarView | undefined;
  await page.route(uploadPattern, async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    accountUpload = (await response.json()) as ProfileAvatarView;
    pending.resolve();
    await releaseAccount.promise;
    try {
      await route.fulfill({ response });
    } finally {
      finishedAccount.resolve();
    }
  });
  try {
    await choose(page, file);
    await pending.promise;
    await page
      .getByRole("button", { name: "返回个人中心", exact: true })
      .click();
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await page
      .getByRole("button", { name: "登录 / 注册", exact: true })
      .click();
    await submitLogin(page, b);
    await page.getByRole("button", { name: "编辑资料", exact: true }).click();
    await expect(
      page.getByRole("textbox", { name: "昵称", exact: true }),
    ).toHaveValue(b.user.nickname);
    releaseAccount.resolve();
    await finishedAccount.promise;
    await expect(page.getByLabel("默认头像", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "个性签名", exact: true }),
    ).toHaveValue("");
    await expect(
      page.getByText("新头像将在保存后生效", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await save(page);
    expect((await b.readUser()).avatarUrl).toBeNull();
    expect((await b.readUser()).bio).toBeNull();
    expect((await a.readUser()).avatarUrl).toBeNull();
    expect((await a.readUser()).bio).toBeNull();
    expect((await page.request.get(accountUpload!.avatarUrl)).status()).toBe(
      404,
    );
  } finally {
    releaseAccount.resolve();
    await page.unroute(uploadPattern);
  }
});
