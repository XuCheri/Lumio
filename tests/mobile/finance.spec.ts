import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { createAccountFinanceFixture } from "../../services/api/src/testing/account-finance-fixture";
import { requireTestDatabaseUrl } from "../../services/api/src/testing/postgres";
import { reserveAuthRequests } from "./login-pacing";
const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const { PrismaClient } = requireApi(
  "@prisma/client",
) as typeof import("../../services/api/node_modules/@prisma/client");
type Account = Awaited<ReturnType<typeof createProfileFixture>>;
const database = () =>
  new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
const ledgerRows = (page: Page) =>
  page.locator('[data-testid^="ledger-"]:visible');
const orderRows = (page: Page) =>
  page.locator('[data-testid^="order-"]:visible');
const visibleRow = (page: Page, id: string) =>
  page.getByTestId(id).filter({ visible: true });
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
async function submitLogin(page: Page, account: Account) {
  await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
  await page.getByPlaceholder("请输入密码").fill(account.password);
  await page.getByText("我已阅读并同意", { exact: true }).click();
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}
async function login(page: Page, account: Account) {
  await page.goto("/login");
  await submitLogin(page, account);
}
async function logoutFromProfile(page: Page) {
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "登录 / 注册", exact: true }),
  ).toBeVisible();
}
async function beginLoginFromProfile(page: Page, account: Account) {
  await page.getByRole("button", { name: "登录 / 注册", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await submitLogin(page, account);
}
test.setTimeout(150_000);

test("本人财务：游客回跳、历史订单快照、125条流水及赠钻、详情刷新持久化", async ({
  page,
}) => {
  await reserveAuthRequests(1, 0, 0);
  const account = await createProfileFixture("财务历史作者"),
    prisma = database();
  const fixture = await createAccountFinanceFixture(prisma, account.user.id);
  const addedOrderId = randomUUID();
  try {
    await page.goto("/profile");
    await page.getByRole("button", { name: "我的订单", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await submitLogin(page, account);
    await expect(page).toHaveURL(/\/orders$/);
    await expect(orderRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多订单", exact: true })
      .click();
    await expect(orderRows(page)).toHaveCount(25);
    expect(
      await orderRows(page).evaluateAll((elements) =>
        elements.map((el) => el.getAttribute("data-testid")),
      ),
    ).toEqual(fixture.orders.map((row) => `order-${row.id}`));
    await expect(
      visibleRow(page, `order-${fixture.ids.pending}`),
    ).toContainText("待支付");
    await expect(visibleRow(page, `order-${fixture.ids.paid}`)).toContainText(
      "已支付，待入账",
    );
    await expect(visibleRow(page, `order-${fixture.ids.topup}`)).toContainText(
      "¥37.00",
    );
    await expect(visibleRow(page, `order-${fixture.ids.member}`)).toContainText(
      "支付渠道未记录",
    );
    await expect(
      visibleRow(page, `order-${fixture.ids.unknown}`),
    ).toContainText("legacy_kind");
    await expect(
      visibleRow(page, `order-${fixture.ids.unknown}`),
    ).toContainText("legacy_channel");
    await prisma.order.create({
      data: {
        id: addedOrderId,
        userId: account.user.id,
        kind: "topup",
        skuId: "new-order-snapshot",
        amountCny: 17,
        status: "pending",
      },
    });
    await page.getByRole("button", { name: "刷新订单", exact: true }).click();
    await expect(orderRows(page)).toHaveCount(20);
    await expect(orderRows(page).first()).toContainText("new-order-snapshot");
    await expect(orderRows(page).first()).toContainText("¥17.00");
    await page.screenshot({ path: "test-results/mobile-finance-orders.png" });
    await page.goto("/wallet");
    await expect(
      page.getByText(
        `钻石 ${fixture.wallet.diamonds} · 扭蛋券 ${fixture.wallet.gachaTickets}\n账户余额 ¥0.00`,
        { exact: true },
      ),
    ).toBeVisible();
    await expect(ledgerRows(page)).toHaveCount(20);
    for (const count of [40, 60, 80, 100, 120, 125]) {
      await page
        .getByRole("button", { name: "加载更多流水", exact: true })
        .click();
      await expect(ledgerRows(page)).toHaveCount(count);
    }
    expect(
      await ledgerRows(page).evaluateAll((elements) =>
        elements.map((el) => el.getAttribute("data-testid")),
      ),
    ).toEqual(fixture.ledger.map((row) => `ledger-${row.id}`));
    const topupRow = visibleRow(page, `ledger-${fixture.ledgerIds[124]}`),
      memberRow = visibleRow(page, `ledger-${fixture.ledgerIds[123]}`);
    await expect(topupRow).toContainText("+330 钻石");
    await expect(topupRow).toContainText(
      `本笔后余额：钻石 ${fixture.wallet.diamonds} · 扭蛋券 0`,
    );
    await expect(memberRow).toContainText("+20 钻石");
    await page
      .getByRole("button", {
        name: `查看流水订单：${fixture.ledgerIds[124]}`,
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/order-detail\\?id=${fixture.ids.topup}$`),
    );
    await expect(visibleRow(page, `order-${fixture.ids.topup}`)).toContainText(
      "retired_diamond_pack",
    );
    await expect(visibleRow(page, `order-${fixture.ids.topup}`)).toContainText(
      "创建于 2026-01-01 08:00:00（北京时间）",
    );
    await expect(visibleRow(page, `order-${fixture.ids.topup}`)).toContainText(
      "¥37.00",
    );
    await expect(ledgerRows(page)).toHaveCount(1);
    await expect(ledgerRows(page)).toContainText("历史充值到账");
    await page.reload();
    await expect(visibleRow(page, `order-${fixture.ids.topup}`)).toContainText(
      "¥37.00",
    );
    await expect(ledgerRows(page)).toContainText("+330 钻石");
    await page.screenshot({
      path: "test-results/mobile-finance-order-detail.png",
      fullPage: true,
    });
    await page.goto("/wallet");
    await expect(ledgerRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多流水", exact: true })
      .click();
    await expect(ledgerRows(page)).toHaveCount(40);
    const reset = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/me/ledger" &&
        !new URL(r.url()).searchParams.has("cursor"),
    );
    await page.getByRole("button", { name: "刷新钱包", exact: true }).click();
    expect((await reset).status()).toBe(200);
    await expect(ledgerRows(page)).toHaveCount(20);
    await page.screenshot({ path: "test-results/mobile-finance-wallet.png" });
  } finally {
    await prisma.order.deleteMany({
      where: { id: addedOrderId, userId: account.user.id },
    });
    await fixture.cleanup();
    await account.cleanup();
    await prisma.$disconnect();
  }
});

test("财务故障恢复：首屏不伪装空记录，续页失败保留内容，订单关联流水也可分页重试", async ({
  page,
}) => {
  await reserveAuthRequests(1, 0, 0);
  const account = await createProfileFixture("财务故障作者"),
    prisma = database();
  const fixture = await createAccountFinanceFixture(prisma, account.user.id);
  try {
    await prisma.ledgerEntry.updateMany({
      where: { id: { in: fixture.ledgerIds.slice(0, 45) } },
      data: { referenceType: "order", referenceId: fixture.ids.topup },
    });
    await login(page, account);
    let walletFail = true,
      firstLedgerFail = true,
      nextLedgerFail = true,
      firstOrdersFail = true,
      nextOrdersFail = true,
      nextDetailFail = true;
    await page.route("**/api/me/wallet", async (route) => {
      if (walletFail) {
        walletFail = false;
        await route.fulfill({
          status: 503,
          json: { message: "测试余额读取中断" },
        });
      } else await route.continue();
    });
    await page.route("**/api/me/ledger?*", async (route) => {
      const cursor = new URL(route.request().url()).searchParams.has("cursor");
      if (!cursor && firstLedgerFail) {
        firstLedgerFail = false;
        await route.fulfill({
          status: 503,
          json: { message: "测试首屏流水中断" },
        });
      } else if (cursor && nextLedgerFail) {
        nextLedgerFail = false;
        await route.fulfill({
          status: 503,
          json: { message: "测试后续流水中断" },
        });
      } else await route.continue();
    });
    await page.goto("/wallet");
    await expect(
      page.getByRole("alert").filter({ hasText: "测试余额读取中断" }),
    ).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "测试首屏流水中断" }),
    ).toBeVisible();
    await expect(page.getByText("暂无收支明细", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByText("钻石 0 · 扭蛋券 0", { exact: false }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "重新加载余额", exact: true })
      .click();
    await expect(
      page.getByText(`钻石 ${fixture.wallet.diamonds}`, { exact: false }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "重新加载流水", exact: true })
      .click();
    await expect(ledgerRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多流水", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试后续流水中断");
    await expect(ledgerRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "重试加载更多流水", exact: true })
      .click();
    await expect(ledgerRows(page)).toHaveCount(40);
    await page.route("**/api/me/orders?*", async (route) => {
      const cursor = new URL(route.request().url()).searchParams.has("cursor");
      if (!cursor && firstOrdersFail) {
        firstOrdersFail = false;
        await route.fulfill({
          status: 503,
          json: { message: "测试首屏订单中断" },
        });
      } else if (cursor && nextOrdersFail) {
        nextOrdersFail = false;
        await route.fulfill({
          status: 503,
          json: { message: "测试后续订单中断" },
        });
      } else await route.continue();
    });
    await page.getByRole("button", { name: "我的订单", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("测试首屏订单中断");
    await expect(page.getByText("暂无订单", { exact: true })).toHaveCount(0);
    await page
      .getByRole("button", { name: "重新加载订单", exact: true })
      .click();
    await expect(orderRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多订单", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试后续订单中断");
    await expect(orderRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "重试加载更多订单", exact: true })
      .click();
    await expect(orderRows(page)).toHaveCount(25);
    await page.route(
      `**/api/me/orders/${fixture.ids.topup}?*`,
      async (route) => {
        if (
          new URL(route.request().url()).searchParams.has("cursor") &&
          nextDetailFail
        ) {
          nextDetailFail = false;
          await route.fulfill({
            status: 503,
            json: { message: "测试关联流水中断" },
          });
        } else await route.continue();
      },
    );
    await page
      .getByRole("button", {
        name: `查看订单：${fixture.ids.topup}`,
        exact: true,
      })
      .click();
    await expect(ledgerRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "加载更多关联流水", exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText("测试关联流水中断");
    await expect(ledgerRows(page)).toHaveCount(20);
    await page
      .getByRole("button", { name: "重试加载更多关联流水", exact: true })
      .click();
    await expect(ledgerRows(page)).toHaveCount(40);
    await page
      .getByRole("button", { name: "加载更多关联流水", exact: true })
      .click();
    await expect(ledgerRows(page)).toHaveCount(46);
    await page
      .getByRole("button", { name: "刷新订单详情", exact: true })
      .click();
    await expect(ledgerRows(page)).toHaveCount(20);
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await fixture.cleanup();
    await account.cleanup();
    await prisma.$disconnect();
  }
});

for (const sameAccount of [false, true])
  test(`财务迟到响应：${sameAccount ? "同账号退出后重新登录" : "切换另一账号"}不接收旧会话数据`, async ({
    page,
  }) => {
    await reserveAuthRequests(2, 0, 0);
    const account = await createProfileFixture("财务账号A"),
      other = sameAccount ? account : await createProfileFixture("财务账号B"),
      prisma = database();
    const fixture = await createAccountFinanceFixture(prisma, account.user.id, {
      ledgerCount: 25,
      orderCount: 5,
    });
    const started = deferred(),
      release = deferred(),
      finished = deferred();
    let held = false;
    try {
      await login(page, account);
      await page.goto("/profile");
      await page.route("**/api/me/ledger?*", async (route) => {
        if (!held) {
          held = true;
          const actual = await route.fetch();
          started.resolve();
          await release.promise;
          try {
            await route.fulfill({ response: actual });
          } catch {
          } finally {
            finished.resolve();
          }
        } else await route.continue();
      });
      await page.getByText("资产明细", { exact: true }).click();
      await started.promise;
      await page.getByRole("button", { name: "返回", exact: true }).click();
      await expect(page).toHaveURL(/\/profile$/);
      await logoutFromProfile(page);
      if (sameAccount)
        await prisma.ledgerEntry.update({
          where: { id: fixture.ledgerIds[24] },
          data: { title: "新会话刷新到账" },
        });
      await beginLoginFromProfile(page, other);
      await expect(page).toHaveURL(/\/profile$/);
      await page.getByText("资产明细", { exact: true }).click();
      if (sameAccount) {
        await expect(ledgerRows(page)).toHaveCount(20);
        await expect(ledgerRows(page).first()).toContainText("新会话刷新到账");
      } else {
        await expect(
          page.getByText("暂无收支明细", { exact: true }),
        ).toBeVisible();
        await expect(ledgerRows(page)).toHaveCount(0);
      }
      release.resolve();
      await finished.promise;
      if (sameAccount) {
        await expect(ledgerRows(page).first()).toContainText("新会话刷新到账");
        await expect(
          page.getByText("历史充值到账", { exact: true }),
        ).toHaveCount(0);
      } else {
        await expect(ledgerRows(page)).toHaveCount(0);
        await page
          .getByRole("button", { name: "我的订单", exact: true })
          .click();
        await expect(page.getByText("暂无订单", { exact: true })).toBeVisible();
        const denied = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === `/api/me/orders/${fixture.ids.topup}`,
        );
        await page.goto(`/order-detail?id=${fixture.ids.topup}`);
        expect((await denied).status()).toBe(404);
        await expect(page.getByRole("alert")).toBeVisible();
        await expect(orderRows(page)).toHaveCount(0);
      }
    } finally {
      release.resolve();
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await fixture.cleanup();
      await account.cleanup();
      if (!sameAccount) await other.cleanup();
      await prisma.$disconnect();
    }
  });
