import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { ADMIN_TEST_PASSWORD } from "../../services/api/src/testing/admin-fixture";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { requireTestDatabaseUrl } from "../../services/api/src/testing/postgres";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const { PrismaClient } = requireApi(
  "@prisma/client",
) as typeof import("../../services/api/node_modules/@prisma/client");

test("官网信息审核：退回重提、并发保护、公开和下架、只读权限及纯文本展示", async ({
  page,
  context,
  browser,
}) => {
  // Two independent sessions and several review transitions need a full-flow
  // budget; per-assertion timeouts remain unchanged.
  test.setTimeout(120000);
  const account = await createProfileFixture("官网审核测试发布者");
  const prisma = new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
  const id = randomUUID();
  const title = `官网信息-${randomUUID().slice(0, 8)}`;
  const base = "http://127.0.0.1:3432";
  const api = `${base}/api`;
  const userPath = `${api}/website/me/publications/${id}`;
  const viewerContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    const runId = process.env.LUMIO_WEBSITE_E2E_RUN_ID;
    await page.goto(`${base}/login`);
    await page.getByLabel("账号", { exact: true }).fill(`${runId}-owner`);
    await page.getByLabel("密码", { exact: true }).fill(ADMIN_TEST_PASSWORD);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(page.getByRole("heading", { name: "数据看板" })).toBeVisible();
    const viewerLogin = await viewerContext.request.post(
      `${api}/admin/auth/login`,
      {
        headers: { origin: base },
        data: { username: `${runId}-viewer`, password: ADMIN_TEST_PASSWORD },
      },
    );
    expect(viewerLogin.status(), await viewerLogin.text()).toBe(200);
    const login = await context.request.post(`${api}/auth/login`, {
      data: { phone: account.user.phone, password: account.password },
    });
    expect(login.status()).toBe(201);
    const headers = {
      authorization: `Bearer ${(await login.json()).accessToken}`,
    };
    const created = await context.request.post(
      `${api}/website/me/publications`,
      {
        headers,
        data: {
          id,
          kind: "artist",
          displayName: "审核测试画师",
          title,
          summary: "真实接口测试创建的信息，测试结束后清理。",
          body: '<img src="invalid-publication-image" onerror="window.__publicationXss = true">\n插画合作说明。',
          city: "衡水",
          contactText: "请通过官网支持邮箱咨询。",
          publisherName: "审核测试发布人",
          publisherPhone: "010-55550124",
          coverStyle: "tide",
        },
      },
    );
    expect(created.status(), await created.text()).toBe(201);
    let row = await created.json();
    // Explicit platform waiver in the dedicated fixture; never fabricate paid.
    expect(
      (
        await prisma.websitePublication.updateMany({
          where: { id, authorId: account.user.id },
          data: { feeWaiverReason: "隔离浏览器审核测试平台豁免：不产生收费" },
        })
      ).count,
    ).toBe(1);
    async function submit() {
      const response = await context.request.post(`${userPath}/submit`, {
        headers,
        data: { revision: row.revision, publicContactConsent: true },
      });
      expect(response.status(), await response.text()).toBe(200);
      row = await response.json();
    }
    async function edit(summary: string) {
      const response = await context.request.patch(userPath, {
        headers,
        data: { revision: row.revision, summary },
      });
      expect(response.status(), await response.text()).toBe(200);
      row = await response.json();
    }
    await submit();

    // viewer uses a real, separate cookie session and sees no review controls.
    const viewer = await viewerContext.newPage();
    await viewer.goto(`${base}/website-publications`);
    const viewerRow = viewer.getByRole("row").filter({ hasText: title });
    await viewerRow.getByRole("button", { name: "查看信息" }).click();
    await expect(viewer.getByRole("dialog")).toContainText(
      "当前账号为只读权限",
    );
    await expect(viewer.getByRole("button", { name: "通过审核" })).toHaveCount(
      0,
    );
    const denied = await viewerContext.request.post(
      `${api}/admin/website-publications/${id}/review`,
      {
        headers: { origin: base },
        data: { revision: row.revision, decision: "approve" },
      },
    );
    expect(denied.status()).toBe(403);
    await viewer.close();

    await page.goto(`${base}/website-publications`);
    await expect(
      page.getByRole("heading", { name: "官网信息审核" }),
    ).toBeVisible();
    await page
      .getByRole("row")
      .filter({ hasText: title })
      .getByRole("button", { name: "查看信息" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText('<img src="invalid-publication-image"');
    await expect(
      dialog.locator('img[src="invalid-publication-image"]'),
    ).toHaveCount(0);
    await dialog.getByRole("button", { name: "退回修改" }).click();
    await expect(dialog.getByRole("alert")).toContainText("请填写退回原因");
    await dialog.getByLabel("官网审核意见").fill("请补充合作范围");
    await dialog.getByRole("button", { name: "退回修改" }).click();
    await expect(dialog.getByRole("status")).toContainText("已退回");
    row = await (await context.request.get(userPath, { headers })).json();
    expect(row.status).toBe("rejected");
    expect(row.reason).toBe("请补充合作范围");
    await edit("已补充：接受插画与品牌视觉合作。 ");
    await submit();
    await dialog.getByRole("button", { name: "重新读取最新内容" }).click();
    await expect(
      dialog.getByRole("button", { name: "通过审核" }),
    ).toBeEnabled();

    // Author edits after the reviewer opens the record: old approval must fail.
    await edit("另一窗口刚修改的合作范围");
    await dialog.getByRole("button", { name: "通过审核" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "重新读取最新内容后再审核",
    );
    await expect(
      dialog.getByRole("button", { name: "通过审核" }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "重新读取最新内容" }).click();
    await expect(dialog).toContainText("另一窗口刚修改的合作范围");
    await expect(dialog.getByRole("button", { name: "通过审核" })).toHaveCount(
      0,
    );
    await submit();
    await dialog.getByRole("button", { name: "重新读取最新内容" }).click();
    await dialog.getByRole("button", { name: "通过审核" }).click();
    await expect(dialog.getByRole("status")).toContainText("信息已公开展示");
    const published = await context.request.get(
      `${api}/website/publications/${id}`,
    );
    expect(published.status()).toBe(200);
    const publicData = await published.json();
    expect(publicData.title).toBe(title);
    expect(publicData.publisherName).toBe("审核测试发布人");
    expect(publicData.publisherPhone).toBe("010-55550124");
    expect(publicData).not.toHaveProperty("contactConsentAt");
    expect(publicData).not.toHaveProperty("author");
    expect(publicData).not.toHaveProperty("reason");
    await dialog.getByRole("button", { name: "下架信息" }).click();
    await expect(dialog.getByRole("alert")).toContainText("请填写下架原因");
    await dialog.getByLabel("官网审核意见").fill("发布者提出修改，暂时下架");
    await dialog.getByRole("button", { name: "下架信息" }).click();
    await expect(dialog.getByRole("status")).toContainText("不再公开展示");
    expect(
      (await context.request.get(`${api}/website/publications/${id}`)).status(),
    ).toBe(404);
    await expect(dialog).toContainText("处理记录");
    await expect(dialog).toContainText("发布者提出修改，暂时下架");
    expect(errors).toEqual([]);
    await page.screenshot({
      path: "test-results/admin-website-publications.png",
      fullPage: true,
    });
  } finally {
    await viewerContext.close();
    try {
      await prisma.adminAuditLog.deleteMany({ where: { targetId: id } });
      await prisma.websitePublication.deleteMany({
        where: { id, authorId: account.user.id },
      });
      await account.cleanup();
    } finally {
      await prisma.$disconnect();
    }
  }
});
