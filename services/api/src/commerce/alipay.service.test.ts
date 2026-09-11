import assert from "node:assert/strict";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  alipayFixture,
  alipayPaidFields,
} from "../testing/alipay-signature-fixture";
import { AlipayService, alipayAmountFen, alipayTime } from "./alipay.service";

const fixture = alipayFixture();
const order = { id: "ali_test-order", amountCny: 30, createdAt: new Date() };
const service = (changes: Record<string, string> = {}) =>
  new AlipayService(
    new ConfigService({ ...fixture.configuration, ...changes }),
  );

test("Alipay configuration requires RSA2 keys, explicit environment, seller PID and exact HTTPS callback", () => {
  assert.deepEqual(service().status(), { ready: true, missing: [] });
  assert.equal(service({ NODE_ENV: "production" }).status().ready, false);
  assert.equal(
    service({
      NODE_ENV: "production",
      ALIPAY_ENVIRONMENT: "production",
    }).status().ready,
    true,
  );
  assert.equal(
    service({
      ALIPAY_PUBLIC_KEY: fixture.configuration.ALIPAY_PRIVATE_KEY,
    }).status().ready,
    false,
  );
  for (const [key, value] of Object.entries({
    ALIPAY_APP_ID: "bad",
    ALIPAY_SELLER_ID: "other",
    ALIPAY_ENVIRONMENT: "",
    ALIPAY_PRIVATE_KEY: "bad",
    ALIPAY_PUBLIC_KEY: "",
    ALIPAY_NOTIFY_URL: "https://merchant.invalid/other",
  })) {
    const subject = service({ [key]: value });
    assert.equal(subject.status().ready, false);
    assert.ok(subject.status().missing.includes(key));
    assert.throws(() => subject.configuration(), ServiceUnavailableException);
  }
  for (const url of [
    "http://merchant.invalid/api/commerce/alipay/notify",
    "https://user:pass@merchant.invalid/api/commerce/alipay/notify",
    "https://merchant.invalid/api/commerce/alipay/notify?x=1",
  ])
    assert.equal(service({ ALIPAY_NOTIFY_URL: url }).status().ready, false);
});

test("APP order signature covers server price, seller, fixed expiry and correct product code", () => {
  const prepared = service().prepare(order, "会员 & 100% + 测试");
  const { fields, biz } = fixture.request(prepared.orderString!);
  assert.equal(fields.method, "alipay.trade.app.pay");
  assert.equal(fields.notify_url, fixture.configuration.ALIPAY_NOTIFY_URL);
  assert.equal(biz.product_code, "QUICK_MSECURITY_PAY");
  assert.equal(biz.total_amount, "30.00");
  assert.equal(biz.seller_id, fixture.configuration.ALIPAY_SELLER_ID);
  assert.equal(biz.out_trade_no, order.id);
  assert.equal(biz.subject, "光与水 · 会员 & 100% + 测试");
  assert.ok(
    Math.abs(
      alipayTime(biz.time_expire).getTime() -
        (order.createdAt.getTime() + 1800000),
    ) < 1000,
  );
  assert.equal(
    service().prepare(
      { ...order, createdAt: new Date(Date.now() - 1800001) },
      "test",
    ).orderString,
    null,
  );
});

test("notification verifies real RSA2, decoded values, expected app and seller; rejects tampering and duplicate fields", () => {
  const subject = service();
  const fields = fixture.signNotify({
    ...alipayPaidFields(order.id),
    subject: "会员 & 100%25 + 测试",
  });
  assert.deepEqual(subject.notification(fields), fields);
  const decoded = Object.fromEntries(
    new URLSearchParams(new URLSearchParams(fields).toString()),
  );
  assert.deepEqual(subject.notification(decoded), fields);
  for (const patch of [
    { total_amount: "300.00" },
    { sign_type: "RSA" },
    { sign: "invalid" },
    { out_trade_no: [order.id, "x"] },
    { subject: { x: "y" } },
  ])
    assert.throws(
      () => subject.notification({ ...fields, ...patch }),
      BadRequestException,
    );
  for (const patch of [
    { app_id: "2021000000000002" },
    { seller_id: "2088000000000002" },
    { auth_app_id: "2021000000000002" },
  ] as Record<string, string>[])
    assert.throws(
      () =>
        subject.notification(
          fixture.signNotify({ ...alipayPaidFields(order.id), ...patch }),
        ),
      BadRequestException,
    );
});

test("payment money, time and state are validated without rounding or local timezone assumptions", () => {
  assert.equal(alipayAmountFen("30.0"), 3000n);
  assert.equal(alipayAmountFen("0.01"), 1n);
  for (const value of [
    "30e0",
    "30.001",
    30,
    "-30",
    "+30",
    "030.00",
    "30.00 ",
    null,
  ])
    assert.throws(() => alipayAmountFen(value), BadRequestException);
  assert.equal(
    alipayTime("2026-09-12 08:00:00").toISOString(),
    "2026-09-12T00:00:00.000Z",
  );
  for (const value of [
    "2026-02-30 08:00:00",
    "2026-09-12 25:00:00",
    "2026-09-12T08:00:00Z",
  ])
    assert.throws(() => alipayTime(value), BadRequestException);
  const fields = alipayPaidFields(order.id);
  assert.equal(service().validateTrade(fields, order).state, "paid");
  assert.deepEqual(
    service().validateTrade(
      { ...fields, gmt_payment: undefined, send_pay_date: undefined },
      order,
    ),
    { state: "paid", tradeNo: fields.trade_no, paidAt: undefined },
  );
  for (const patch of [
    { out_trade_no: "other" },
    { total_amount: "0.01" },
    { trade_no: "abc" },
    { trade_status: "unknown" },
    { trans_currency: "USD" },
    { gmt_payment: "2099-01-01 00:00:00" },
    { gmt_payment: "2000-01-01 00:00:00" },
  ])
    assert.throws(
      () => service().validateTrade({ ...fields, ...patch }, order),
      BadRequestException,
    );
});

test("query signs request, verifies exact original response, fails closed on missing/invalid signature, mismatch and transport errors", async (t) => {
  const subject = service();
  const data = { code: "10000", ...alipayPaidFields(order.id) };
  let response = () =>
    new Response(fixture.response(data, JSON.stringify(data, null, 2)));
  t.mock.method(
    globalThis,
    "fetch",
    async (url: unknown, init?: RequestInit) => {
      assert.equal(url, "https://openapi-sandbox.dl.alipaydev.com/gateway.do");
      assert.equal(init?.redirect, "error");
      const signed = fixture.request(String(init?.body));
      assert.equal(signed.fields.method, "alipay.trade.query");
      assert.deepEqual(signed.biz, { out_trade_no: order.id });
      return response();
    },
  );
  assert.equal((await subject.query(order)).state, "paid");
  for (const raw of [
    JSON.stringify({ alipay_trade_query_response: data }),
    fixture.response(data).replace('"30.00"', '"30.01"'),
    fixture.response({ ...data, out_trade_no: "other" }),
    fixture.response({ ...data, total_amount: "0.01" }),
    fixture.response({ code: "40004", sub_code: "OTHER" }),
    "not json",
    "x".repeat(128 * 1024 + 1),
  ]) {
    response = () => new Response(raw);
    await assert.rejects(subject.query(order), ServiceUnavailableException);
  }
  response = () =>
    new Response(
      fixture.response({ code: "40004", sub_code: "ACQ.TRADE_NOT_EXIST" }),
    );
  assert.equal((await subject.query(order)).state, "missing");
  response = () => {
    throw new Error("network secret data");
  };
  await assert.rejects(
    subject.query(order),
    (e: unknown) =>
      e instanceof ServiceUnavailableException && !e.message.includes("secret"),
  );
});
