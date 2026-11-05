import assert from "node:assert/strict";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { websiteAlipayFixture } from "../testing/website-alipay-fixture";
import { WebsiteAlipayService } from "./website-alipay.service";
const fixture = websiteAlipayFixture();
const order = {
  id: "wp_c62c3ef4-e739-4ae8-834e-39d531a92e49",
  amountFen: 2000,
  createdAt: new Date(),
  expiresAt: new Date(Date.now() + 1800000),
};
const service = (patch: Record<string, string> = {}) =>
  new WebsiteAlipayService(
    new ConfigService({ ...fixture.configuration, ...patch }),
  );
const fields = (patch: Record<string, string> = {}) => ({
  out_trade_no: order.id,
  total_amount: "20.00",
  trade_status: "TRADE_SUCCESS",
  trade_no: "202611050000000001",
  ...patch,
});

test("website payment fails closed unless price, explicit enable, products and valid dedicated credentials exist", () => {
  assert.equal(
    new WebsiteAlipayService(new ConfigService({})).status().enabled,
    false,
  );
  assert.equal(service().status().enabled, true);
  for (const [key, value] of Object.entries({
    WEBSITE_ALIPAY_ENABLED: "false",
    WEBSITE_PUBLICATION_PRICE_FEN: "",
    WEBSITE_ALIPAY_APP_ID: "invalid",
    WEBSITE_ALIPAY_SELLER_ID: "123",
    WEBSITE_ALIPAY_ENVIRONMENT: "",
    WEBSITE_ALIPAY_PUBLIC_KEY: "not-a-key",
    WEBSITE_ALIPAY_NOTIFY_URL: "https://merchant.invalid/other",
    WEBSITE_ALIPAY_RETURN_URL: "https://merchant.invalid/studio.html?auth=bad",
  })) {
    const s = service({ [key]: value });
    assert.equal(s.status().enabled, false, key);
    assert.throws(() => s.configuration(), ServiceUnavailableException);
  }
  assert.equal(service({ NODE_ENV: "production" }).status().enabled, false);
  assert.equal(
    service({
      NODE_ENV: "production",
      WEBSITE_ALIPAY_ENVIRONMENT: "production",
    }).status().enabled,
    true,
  );
  assert.equal(
    service({ WEBSITE_PUBLICATION_PRICE_FEN: "0" }).status().enabled,
    false,
  );
  assert.equal(
    service({ WEBSITE_PUBLICATION_PRICE_FEN: "20.5" }).status().enabled,
    false,
  );
  assert.equal(
    service({
      WEBSITE_ALIPAY_PC_ENABLED: "false",
      WEBSITE_ALIPAY_WAP_ENABLED: "false",
    }).status().enabled,
    false,
  );
});
test("PC/WAP URLs have real RSA2 signatures covering fixed fen price, identity, expiry, callback and product", () => {
  for (const terminal of ["pc", "wap"] as const) {
    const url = new URL(service().prepare(order, terminal));
    assert.equal(url.origin, "https://openapi-sandbox.dl.alipaydev.com");
    const { fields: f, biz } = fixture.request(url.search.slice(1));
    assert.equal(
      f.method,
      terminal === "pc" ? "alipay.trade.page.pay" : "alipay.trade.wap.pay",
    );
    assert.equal(
      biz.product_code,
      terminal === "pc" ? "FAST_INSTANT_TRADE_PAY" : "QUICK_WAP_WAY",
    );
    assert.equal(biz.total_amount, "20.00");
    assert.equal(biz.out_trade_no, order.id);
    assert.equal(biz.seller_id, fixture.configuration.WEBSITE_ALIPAY_SELLER_ID);
    assert.equal(f.notify_url, fixture.configuration.WEBSITE_ALIPAY_NOTIFY_URL);
    assert.equal(
      f.return_url,
      "https://merchant.invalid/studio.html?payment=c62c3ef4-e739-4ae8-834e-39d531a92e49",
    );
    assert.ok(biz.time_expire);
  }
  assert.throws(
    () =>
      service().prepare(
        { ...order, expiresAt: new Date(Date.now() - 1) },
        "pc",
      ),
    BadRequestException,
  );
  assert.throws(
    () => service({ WEBSITE_ALIPAY_PC_ENABLED: "false" }).prepare(order, "pc"),
    ServiceUnavailableException,
  );
});
test("website notifications reject tampering, duplicate form fields, wrong app/seller and amount", () => {
  const s = service();
  const signed = fixture.signNotify(fields());
  assert.deepEqual(s.notification(signed), signed);
  assert.equal(s.validateTrade(signed, order).state, "paid");
  assert.throws(
    () => s.notification({ ...signed, total_amount: "0.01" }),
    BadRequestException,
  );
  assert.throws(
    () => s.notification({ ...signed, out_trade_no: [order.id, "other"] }),
    BadRequestException,
  );
  for (const patch of [
    { app_id: "2021000000000002" },
    { seller_id: "2088000000000002" },
    { sign_type: "RSA" },
  ] as Record<string, string>[])
    assert.throws(
      () => s.notification(fixture.signNotify({ ...fields(), ...patch })),
      BadRequestException,
    );
  assert.throws(
    () => s.validateTrade(fields({ total_amount: "20.01" }), order),
    BadRequestException,
  );
});
test("website query verifies exact signed response bytes at the fixed vendor gateway", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = (async (input, init) => {
      assert.equal(
        String(input),
        "https://openapi-sandbox.dl.alipaydev.com/gateway.do",
      );
      assert.equal(init?.redirect, "error");
      const parsed = fixture.request(String(init?.body));
      assert.equal(parsed.fields.method, "alipay.trade.query");
      assert.equal(parsed.biz.out_trade_no, order.id);
      return new Response(fixture.response({ code: "10000", ...fields() }));
    }) as typeof fetch;
    assert.equal((await service().query(order)).state, "paid");
    globalThis.fetch = (async () =>
      new Response(
        fixture
          .response({ code: "10000", ...fields() })
          .replace('"20.00"', '"0.01"'),
      )) as typeof fetch;
    await assert.rejects(service().query(order), ServiceUnavailableException);
    globalThis.fetch = (async () =>
      new Response("x".repeat(128 * 1024 + 1))) as typeof fetch;
    await assert.rejects(service().query(order), ServiceUnavailableException);
  } finally {
    globalThis.fetch = previous;
  }
});
