import { generateKeyPairSync, sign, verify } from "node:crypto";
import assert from "node:assert/strict";

/** Independent RSA signer for the fake vendor; no production key or payment endpoint is used. */
export function alipayFixture() {
  const merchant = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const vendor = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const configuration = {
    ALIPAY_APP_ID: "2021000000000001",
    ALIPAY_SELLER_ID: "2088000000000001",
    ALIPAY_ENVIRONMENT: "sandbox",
    ALIPAY_PRIVATE_KEY: merchant.privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
    ALIPAY_PUBLIC_KEY: vendor.publicKey
      .export({ type: "spki", format: "pem" })
      .toString(),
    ALIPAY_NOTIFY_URL: "https://merchant.invalid/api/commerce/alipay/notify",
  };
  const textToSign = (fields: Record<string, string>, notify = false) =>
    Object.keys(fields)
      .filter(
        (key) =>
          key !== "sign" &&
          !(notify && key === "sign_type") &&
          fields[key] !== "",
      )
      .sort()
      .map((key) => `${key}=${fields[key]}`)
      .join("&");
  return {
    configuration,
    signNotify(fields: Record<string, string>) {
      const data = {
        sign_type: "RSA2",
        app_id: configuration.ALIPAY_APP_ID,
        seller_id: configuration.ALIPAY_SELLER_ID,
        ...fields,
      };
      return {
        ...data,
        sign: sign(
          "RSA-SHA256",
          Buffer.from(textToSign(data, true)),
          vendor.privateKey,
        ).toString("base64"),
      };
    },
    response(
      data: Record<string, unknown>,
      rawValue = JSON.stringify(data),
      method = "alipay_trade_query_response",
    ) {
      const signature = sign(
        "RSA-SHA256",
        Buffer.from(rawValue),
        vendor.privateKey,
      ).toString("base64");
      return `{"${method}":${rawValue},"sign":"${signature}"}`;
    },
    request(orderString: string) {
      const fields = Object.fromEntries(new URLSearchParams(orderString));
      assert.equal(fields.sign_type, "RSA2");
      assert.equal(fields.app_id, configuration.ALIPAY_APP_ID);
      assert.ok(
        verify(
          "RSA-SHA256",
          Buffer.from(textToSign(fields)),
          merchant.publicKey,
          Buffer.from(fields.sign!, "base64"),
        ),
      );
      return {
        fields,
        biz: JSON.parse(fields.biz_content!) as Record<string, unknown>,
      };
    },
  };
}

export function alipayPaidFields(
  orderId: string,
  tradeNo = "20260912000000000001",
): Record<string, string> {
  const time = new Date(Date.now() + 8 * 3600_000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  return {
    out_trade_no: orderId,
    trade_no: tradeNo,
    total_amount: "30.00",
    trade_status: "TRADE_SUCCESS",
    gmt_payment: time,
    send_pay_date: time,
  };
}
