import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { AlipaySdk } from "alipay-sdk";
import { CREDENTIAL_GROUPS } from "../config/credentials";

const TTL = 30 * 60_000;
const MAX_RESPONSE_BYTES = 128 * 1024;
export type AlipayExpectation = {
  id: string;
  amountCny: number;
  createdAt: Date;
};
export type AlipayTrade = {
  state: "pending" | "closed" | "paid" | "missing";
  tradeNo?: string;
  paidAt?: Date;
};

/** Integers only: never compare a payment amount using floating point parsing. */
export function alipayAmountFen(value: unknown): bigint {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d{0,10})(\.\d{1,2})?$/.test(value)
  )
    throw new BadRequestException("支付宝交易金额格式无效");
  const [yuan, fraction = ""] = value.split(".");
  return BigInt(yuan!) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function alipayTime(value: unknown): Date {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
  )
    throw new BadRequestException("支付宝交易时间无效");
  const date = new Date(`${value.replace(" ", "T")}+08:00`);
  if (!Number.isFinite(date.getTime()) || chinaTime(date) !== value)
    throw new BadRequestException("支付宝交易时间无效");
  return date;
}

function chinaTime(date: Date): string {
  return new Date(date.getTime() + 8 * 3600_000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

@Injectable()
export class AlipayService {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  private readConfiguration() {
    const get = (name: string) => this.config.get<string>(name)?.trim() ?? "";
    const problems: string[] = CREDENTIAL_GROUPS.alipay.keys.filter(
      (key) => !get(key),
    );
    const appId = get("ALIPAY_APP_ID");
    const sellerId = get("ALIPAY_SELLER_ID");
    const environment = get("ALIPAY_ENVIRONMENT");
    const notifyUrl = get("ALIPAY_NOTIFY_URL");
    if (!/^\d{16}$/.test(appId)) problems.push("ALIPAY_APP_ID");
    if (!/^2088\d{12}$/.test(sellerId)) problems.push("ALIPAY_SELLER_ID");
    if (
      !["production", "sandbox"].includes(environment) ||
      (this.config.get<string>("NODE_ENV") === "production" &&
        environment === "sandbox")
    )
      problems.push("ALIPAY_ENVIRONMENT");
    try {
      const url = new URL(notifyUrl);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== "/api/commerce/alipay/notify"
      )
        throw new Error("URL");
    } catch {
      problems.push("ALIPAY_NOTIFY_URL");
    }
    let privateKey = "";
    let publicKey = "";
    for (const field of ["ALIPAY_PRIVATE_KEY", "ALIPAY_PUBLIC_KEY"] as const) {
      try {
        const value = get(field).replace(/\\n/g, "\n");
        if (field === "ALIPAY_PUBLIC_KEY" && value.includes("PRIVATE KEY"))
          throw new Error("Expected public key");
        const key =
          field === "ALIPAY_PRIVATE_KEY"
            ? createPrivateKey(value)
            : createPublicKey(value);
        if (
          key.asymmetricKeyType !== "rsa" ||
          (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
        )
          throw new Error("RSA key");
        if (field === "ALIPAY_PRIVATE_KEY")
          privateKey = key.export({ type: "pkcs8", format: "pem" }).toString();
        else publicKey = key.export({ type: "spki", format: "pem" }).toString();
      } catch {
        problems.push(field);
      }
    }
    return {
      appId,
      sellerId,
      environment,
      notifyUrl,
      privateKey,
      publicKey,
      problems: [...new Set(problems)],
    };
  }

  status() {
    const { problems } = this.readConfiguration();
    return { ready: !problems.length, missing: problems };
  }

  configuration() {
    const value = this.readConfiguration();
    if (value.problems.length)
      throw new ServiceUnavailableException(
        `支付宝配置缺失或无效：${value.problems.join("、")}`,
      );
    return value;
  }

  private sdk(value = this.configuration()): AlipaySdk {
    return new AlipaySdk({
      appId: value.appId,
      privateKey: value.privateKey,
      keyType: "PKCS8",
      alipayPublicKey: value.publicKey,
      signType: "RSA2",
      camelcase: false,
    });
  }

  prepare(order: AlipayExpectation, label: string) {
    const c = this.configuration();
    const expiresAt = new Date(order.createdAt.getTime() + TTL);
    if (expiresAt.getTime() <= Date.now())
      return { orderString: null, expiresAt: expiresAt.toISOString() };
    const orderString = this.sdk(c).sdkExecute("alipay.trade.app.pay", {
      notifyUrl: c.notifyUrl,
      bizContent: {
        out_trade_no: order.id,
        total_amount: `${order.amountCny}.00`,
        product_code: "QUICK_MSECURITY_PAY",
        subject: `光与水 · ${label}`,
        seller_id: c.sellerId,
        time_expire: chinaTime(expiresAt),
      },
    });
    return { orderString, expiresAt: expiresAt.toISOString() };
  }

  /** Express decodes form values once. Never URL-decode them a second time before RSA2 verification. */
  notification(body: unknown): Record<string, string> {
    const c = this.configuration();
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new BadRequestException("支付宝通知格式无效");
    const fields = Object.entries(body);
    if (
      !fields.length ||
      fields.length > 100 ||
      fields.some(
        ([key, value]) =>
          !/^[a-z][a-z0-9_]{0,63}$/.test(key) ||
          typeof value !== "string" ||
          value.length > 16_384,
      )
    )
      throw new BadRequestException("支付宝通知字段无效");
    const data = Object.fromEntries(fields) as Record<string, string>;
    let verified = false;
    try {
      verified =
        data.sign_type === "RSA2" && this.sdk(c).checkNotifySignV2(data);
    } catch {
      /* SDK errors may contain the raw body. Do not expose them. */
    }
    if (!verified) throw new BadRequestException("支付宝通知验签失败");
    if (
      data.app_id !== c.appId ||
      data.seller_id !== c.sellerId ||
      (data.auth_app_id && data.auth_app_id !== c.appId)
    )
      throw new BadRequestException("支付宝通知应用或收款方不匹配");
    if (!data.out_trade_no || !/^[a-zA-Z0-9_-]{1,64}$/.test(data.out_trade_no))
      throw new BadRequestException("支付宝商户订单号无效");
    return data;
  }

  validateTrade(
    data: Record<string, unknown>,
    order: AlipayExpectation,
  ): AlipayTrade {
    if (
      data.out_trade_no !== order.id ||
      alipayAmountFen(data.total_amount) !== BigInt(order.amountCny) * 100n
    )
      throw new BadRequestException("支付宝订单或金额不匹配");
    const c = this.configuration();
    if (
      (data.seller_id && data.seller_id !== c.sellerId) ||
      (data.app_id && data.app_id !== c.appId) ||
      (data.trans_currency && data.trans_currency !== "CNY")
    )
      throw new BadRequestException("支付宝交易归属或币种不匹配");
    if (data.trade_status === "WAIT_BUYER_PAY") return { state: "pending" };
    if (data.trade_status === "TRADE_CLOSED") return { state: "closed" };
    if (
      !["TRADE_SUCCESS", "TRADE_FINISHED"].includes(
        String(data.trade_status),
      ) ||
      typeof data.trade_no !== "string" ||
      !/^\d{1,64}$/.test(data.trade_no)
    )
      throw new BadRequestException("支付宝交易状态无效");
    const paymentTime = data.gmt_payment ?? data.send_pay_date;
    const paidAt =
      paymentTime === undefined ? undefined : alipayTime(paymentTime);
    if (
      paidAt &&
      (paidAt.getTime() < order.createdAt.getTime() - 60_000 ||
        paidAt.getTime() > Date.now() + 60_000)
    )
      throw new BadRequestException("支付宝付款时间不匹配");
    return { state: "paid", tradeNo: data.trade_no, paidAt };
  }

  /** Use the fixed vendor gateway and verify its original signed response bytes, including business errors. */
  async query(order: AlipayExpectation): Promise<AlipayTrade> {
    const data = await this.request("alipay.trade.query", order.id);
    if (data.code === "40004" && data.sub_code === "ACQ.TRADE_NOT_EXIST")
      return { state: "missing" };
    try {
      if (data.code !== "10000") throw new Error("upstream declined");
      return this.validateTrade(data, order);
    } catch {
      throw new ServiceUnavailableException(
        "暂时无法确认支付宝付款结果，请稍后同步订单，勿重复付款",
      );
    }
  }

  async close(orderId: string): Promise<void> {
    const data = await this.request("alipay.trade.close", orderId);
    if (data.code === "10000" && data.out_trade_no === orderId) return;
    // A paid or not-yet-created trade is resolved by a fresh signed query, never by the client cancellation alone.
    if (
      data.code === "40004" &&
      [
        "ACQ.TRADE_NOT_EXIST",
        "ACQ.TRADE_HAS_SUCCESS",
        "ACQ.TRADE_STATUS_ERROR",
      ].includes(String(data.sub_code))
    )
      return;
    throw new ServiceUnavailableException(
      "暂时无法关闭支付宝订单，请同步购买记录",
    );
  }

  private async request(
    method: "alipay.trade.query" | "alipay.trade.close",
    orderId: string,
  ): Promise<Record<string, unknown>> {
    const c = this.configuration();
    const sdk = this.sdk(c);
    const gateway =
      c.environment === "production"
        ? "https://openapi.alipay.com/gateway.do"
        : "https://openapi-sandbox.dl.alipaydev.com/gateway.do";
    const body = sdk.sdkExecute(method, {
      bizContent: { out_trade_no: orderId },
    });
    try {
      const response = await fetch(gateway, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
        headers: {
          "content-type": "application/x-www-form-urlencoded;charset=utf-8",
          accept: "application/json",
        },
        body,
      });
      if (
        !response.ok ||
        !response.body ||
        Number(response.headers.get("content-length") ?? 0) > MAX_RESPONSE_BYTES
      )
        throw new Error("upstream response");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > MAX_RESPONSE_BYTES)
            throw new Error("upstream response too large");
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const key = `${method.replaceAll(".", "_")}_response`;
      if (
        !parsed ||
        typeof parsed.sign !== "string" ||
        !parsed[key] ||
        typeof parsed[key] !== "object" ||
        Array.isArray(parsed[key])
      )
        throw new Error("upstream format");
      sdk.checkResponseSign(raw, key, parsed.sign, "");
      return parsed[key] as Record<string, unknown>;
    } catch {
      throw new ServiceUnavailableException(
        "暂时无法确认支付宝付款结果，请稍后同步订单，勿重复付款",
      );
    }
  }
}
