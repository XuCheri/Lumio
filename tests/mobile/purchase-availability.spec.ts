import { expect, test } from "@playwright/test";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createProfileFixture } from "../../services/api/src/testing/profile-fixture";
import { reservePasswordLogins } from "./login-pacing";

const requireApi = createRequire(
  resolve(process.cwd(), "services/api/package.json"),
);
const { PrismaClient } = requireApi(
  "@prisma/client",
) as typeof import("../../services/api/node_modules/@prisma/client");

test("充值和会员要求登录；网页端不创建无法支付的订单或开发赠钻", async ({
  page,
}) => {
  await reservePasswordLogins(1);
  const account = await createProfileFixture("购买入口测试", 111);
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.TEST_DATABASE_URL! } },
  });
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/commerce\/orders|\/wallet\/dev-grant/.test(request.url())
    )
      writes.push(request.url());
  });
  try {
    await page.goto("/membership");
    await page.getByRole("button", { name: "登录后购买会员" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByPlaceholder("请输入手机号").fill(account.user.phone!);
    await page.getByPlaceholder("请输入密码").fill(account.password);
    await page.getByText("我已阅读并同意", { exact: true }).click();
    await page.getByText("登录", { exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto("/wallet");
    await page.getByText("充值", { exact: true }).click();
    await expect(
      page.getByRole("button", { name: "充值暂未开放" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "充值暂未开放" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByText("当前设备暂未开放充值，开放后可在这里购买。", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/当前为开发入账|缺少 APPLE_|写入环境变量/),
    ).toHaveCount(0);
    await page.screenshot({
      path: "test-results/mobile-purchase-unavailable.png",
      animations: "disabled",
    });
    await page.goto("/membership");
    await expect(
      page.getByRole("button", { name: "会员购买暂未开放" }),
    ).toBeDisabled();
    await expect(
      page.getByText("当前设备暂未开放会员购买。", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/mobile-membership-unavailable.png",
      animations: "disabled",
    });
    expect(writes).toEqual([]);
    expect(
      (
        await prisma.wallet.findUniqueOrThrow({
          where: { userId: account.user.id },
        })
      ).diamonds,
    ).toBe(111);
    expect(
      await prisma.order.count({ where: { userId: account.user.id } }),
    ).toBe(0);
    expect(
      await prisma.ledgerEntry.count({ where: { userId: account.user.id } }),
    ).toBe(0);
  } finally {
    await prisma.$disconnect();
    await account.cleanup();
  }
});
