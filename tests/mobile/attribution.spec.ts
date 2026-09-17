import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { reserveAuthRequests } from "./login-pacing";

test("真实目录展示商家和多画师，画师参与奖池与商家页面可访问", async ({
  page,
  playwright,
}) => {
  await reserveAuthRequests(0, 0, 1);
  expect(
    (await page.request.get("/_expo/static/missing-attribution.js")).status(),
  ).toBe(404);
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3411/api/",
    extraHTTPHeaders: { origin: "http://127.0.0.1:3412" },
  });
  try {
    expect(
      (
        await admin.post("./admin/auth/login", {
          data: {
            username: `${process.env.LUMIO_E2E_RUN_ID}-owner`,
            password: "LumioAdminTest2026!",
          },
        })
      ).status(),
    ).toBe(200);
    const artists = [0, 1].map((i) => ({
      id: randomUUID(),
      displayName: `H5 联合作画 ${i}`,
    }));
    const merchant = { id: randomUUID(), displayName: "H5 自营商家" };
    for (const [kind, profiles] of [
      ["artists", artists],
      ["merchants", [merchant]],
    ] as const)
      for (const profile of profiles)
        expect(
          (
            await admin.post(`./admin/${kind}`, {
              data: {
                ...profile,
                bio: "",
                status: "active",
                ...(kind === "merchants" ? { kind: "self_operated" } : {}),
              },
            })
          ).status(),
        ).toBe(201);
    const pools = await (await admin.get("./catalog/pools")).json();
    const pool = pools[0];
    const first = pool.currentVersion.items[0];
    expect(
      (
        await admin.put(`./admin/attribution/pools/${pool.id}`, {
          data: { revision: 1, merchantId: merchant.id },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await admin.put(`./admin/attribution/products/${first.productId}`, {
          data: { revision: 1, artistIds: artists.map((a) => a.id) },
        })
      ).status(),
    ).toBe(200);
    await page.goto(`/pool/${pool.id}`);
    await expect(
      page.getByText(merchant.displayName, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `参与画师：${artists.map((a) => a.displayName).join("、")}`,
        { exact: true },
      ),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText(
        `参与画师：${artists.map((a) => a.displayName).join("、")}`,
        { exact: true },
      ),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/mobile-attribution.png",
      fullPage: true,
    });
    await page.getByText(merchant.displayName, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/shop/${merchant.id}$`));
    // 刷新同时验收商家深链，避免移动导航栈保留的旧奖池页面参与定位。
    await page.reload();
    await expect(
      page.getByText(merchant.displayName, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(pool.title, { exact: true })).toBeVisible();
    await page.goto(`/artist/${artists[1]!.id}`);
    await expect(
      page.getByText(`${artists[1]!.displayName} · 参与奖池`, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(pool.title, { exact: true })).toBeVisible();
    await page.goto("/");
    await page.getByRole("button", { name: /画师上新，H5 联合作画/ }).click();
    await expect(page).toHaveURL(/\/artist\//);
    await page.reload();
    await expect(page.getByText(pool.title, { exact: true })).toBeVisible();
    expect(runtimeErrors).toEqual([]);
  } finally {
    await admin.dispose();
  }
});
