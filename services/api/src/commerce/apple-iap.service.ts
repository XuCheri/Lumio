import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createPrivateKey, sign } from "node:crypto";
import {
  Environment,
  InAppOwnershipType,
  SignedDataVerifier,
  TransactionReason,
  Type,
  VerificationException,
  VerificationStatus,
  type JWSTransactionDecodedPayload,
} from "@apple/app-store-server-library";
import { CREDENTIAL_GROUPS } from "../config/credentials";
import { APPLE_ROOT_CERTIFICATES } from "./apple-root-certificates";

export interface AppleIapConfiguration {
  bundleId: string;
  issuer: string;
  keyId: string;
  privateKey: ReturnType<typeof createPrivateKey>;
  environment: Environment.SANDBOX | Environment.PRODUCTION;
  appId?: number;
}

export interface ApplePurchaseExpectation {
  transactionId: string;
  productId: string;
  appAccountToken: string;
  createdAt: Date;
  kind: string;
}

const MAX_RESPONSE_BYTES = 128 * 1024;
const CLOCK_SKEW_MS = 60_000;

@Injectable()
export class AppleIapService {
  private cachedVerifier?: { key: string; value: SignedDataVerifier };

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  status(): { ready: boolean; missing: string[] } {
    const missing = this.readConfiguration().problems;
    return { ready: missing.length === 0, missing };
  }

  configuration(): AppleIapConfiguration {
    const { value, problems } = this.readConfiguration();
    if (!value || problems.length)
      throw new ServiceUnavailableException(
        `Apple IAP 配置缺失或无效：${problems.join("、")}`,
      );
    return value;
  }

  private readConfiguration(): {
    value?: AppleIapConfiguration;
    problems: string[];
  } {
    const get = (name: string) => this.config.get<string>(name)?.trim() ?? "";
    const problems: string[] = CREDENTIAL_GROUPS.apple_iap.keys.filter(
      (name) => !get(name),
    );
    const env = get("APPLE_IAP_ENVIRONMENT");
    if (!["sandbox", "production"].includes(env))
      problems.push("APPLE_IAP_ENVIRONMENT");
    const appIdText = get("APPLE_IAP_APP_ID");
    const appId = Number(appIdText);
    if (
      (env === "production" || appIdText) &&
      (!/^\d+$/.test(appIdText) || !Number.isSafeInteger(appId) || appId <= 0)
    )
      problems.push("APPLE_IAP_APP_ID");
    let privateKey: ReturnType<typeof createPrivateKey> | undefined;
    try {
      const value = get("APPLE_IAP_PRIVATE_KEY");
      privateKey = createPrivateKey(
        value.includes("BEGIN")
          ? value.replace(/\\n/g, "\n")
          : `-----BEGIN PRIVATE KEY-----\n${value}\n-----END PRIVATE KEY-----`,
      );
      if (
        privateKey.asymmetricKeyType !== "ec" ||
        privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1"
      )
        throw new Error("wrong key type");
    } catch {
      problems.push("APPLE_IAP_PRIVATE_KEY");
    }
    if (problems.length || !privateKey)
      return { problems: [...new Set(problems)] };
    return {
      problems: [],
      value: {
        bundleId: get("APPLE_IAP_BUNDLE_ID"),
        issuer: get("APPLE_IAP_ISSUER_ID"),
        keyId: get("APPLE_IAP_KEY_ID"),
        privateKey,
        environment:
          env === "production" ? Environment.PRODUCTION : Environment.SANDBOX,
        ...(appIdText ? { appId } : {}),
      },
    };
  }

  /** Kept separate so isolated tests can use their own CA without any runtime bypass setting. */
  protected createVerifier(
    settings: AppleIapConfiguration,
  ): SignedDataVerifier {
    return new SignedDataVerifier(
      APPLE_ROOT_CERTIFICATES,
      true,
      settings.environment,
      settings.bundleId,
      settings.appId,
    );
  }

  private verifier(settings: AppleIapConfiguration): SignedDataVerifier {
    const key = JSON.stringify([
      settings.bundleId,
      settings.environment,
      settings.appId,
    ]);
    if (this.cachedVerifier?.key !== key)
      this.cachedVerifier = { key, value: this.createVerifier(settings) };
    return this.cachedVerifier!.value;
  }

  async verify(
    expected: ApplePurchaseExpectation,
  ): Promise<JWSTransactionDecodedPayload> {
    if (!/^\d{1,128}$/.test(expected.transactionId))
      throw new BadRequestException("Apple 交易号无效");
    const settings = this.configuration();
    const compact = await this.fetchTransaction(
      settings,
      expected.transactionId,
    );
    let transaction: JWSTransactionDecodedPayload;
    try {
      const parts = compact.split(".");
      if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2])
        throw new Error("invalid JWS");
      const header = JSON.parse(
        Buffer.from(parts[0], "base64url").toString("utf8"),
      );
      if (header.alg !== "ES256") throw new Error("invalid JWS");
      transaction =
        await this.verifier(settings).verifyAndDecodeTransaction(compact);
    } catch (error) {
      if (
        error instanceof VerificationException &&
        error.status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE
      )
        throw new ServiceUnavailableException(
          "Apple 证书状态暂时无法核验，请稍后重试",
        );
      throw new BadRequestException("Apple 交易签名或应用环境无效");
    }
    validateApplePurchase(transaction, expected, Date.now());
    return transaction;
  }

  private async fetchTransaction(
    settings: AppleIapConfiguration,
    transactionId: string,
  ): Promise<string> {
    const host =
      settings.environment === Environment.PRODUCTION
        ? "https://api.storekit.itunes.apple.com"
        : "https://api.storekit-sandbox.itunes.apple.com";
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(
      JSON.stringify({ alg: "ES256", kid: settings.keyId, typ: "JWT" }),
    ).toString("base64url");
    const body = Buffer.from(
      JSON.stringify({
        iss: settings.issuer,
        iat: now,
        exp: now + 300,
        aud: "appstoreconnect-v1",
        bid: settings.bundleId,
      }),
    ).toString("base64url");
    const signature = sign("SHA256", Buffer.from(`${header}.${body}`), {
      key: settings.privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
    try {
      const response = await fetch(
        `${host}/inApps/v1/transactions/${transactionId}`,
        {
          headers: { Authorization: `Bearer ${header}.${body}.${signature}` },
          signal: AbortSignal.timeout(10_000),
          redirect: "error",
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404)
          throw new BadRequestException("Apple 交易不存在");
        throw new ServiceUnavailableException(
          "Apple 交易查询暂不可用，请稍后重试",
        );
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("empty response");
      const chunks: Uint8Array[] = [];
      let length = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > MAX_RESPONSE_BYTES)
            throw new Error("oversized response");
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (
        typeof result.signedTransactionInfo !== "string" ||
        !result.signedTransactionInfo
      )
        throw new Error("missing signed transaction");
      return result.signedTransactionInfo;
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      throw new ServiceUnavailableException(
        "Apple 交易查询暂不可用，请稍后重试",
      );
    }
  }
}

/** Business checks run only after the signature, Apple chain, bundle and environment are verified. */
export function validateApplePurchase(
  transaction: JWSTransactionDecodedPayload,
  expected: ApplePurchaseExpectation,
  now: number,
): void {
  const reject = (message: string) => {
    throw new BadRequestException(message);
  };
  if (transaction.transactionId !== expected.transactionId)
    reject("Apple 交易号与查询不一致");
  if (transaction.productId !== expected.productId)
    reject("Apple 交易商品与订单不一致");
  if (
    !transaction.appAccountToken ||
    transaction.appAccountToken.toLowerCase() !==
      expected.appAccountToken.toLowerCase()
  )
    reject("Apple 交易与订单购买绑定不一致");
  if (
    transaction.quantity !== 1 ||
    transaction.inAppOwnershipType !== InAppOwnershipType.PURCHASED
  )
    reject("Apple 交易数量或购买归属不符合订单");
  const expectedType =
    expected.kind === "topup"
      ? Type.CONSUMABLE
      : expected.kind === "membership"
        ? Type.NON_RENEWING_SUBSCRIPTION
        : undefined;
  if (
    !expectedType ||
    transaction.type !== expectedType ||
    transaction.transactionReason !== TransactionReason.PURCHASE
  )
    reject("Apple 商品类型或交易原因不符合订单");
  if (
    transaction.revocationDate !== undefined ||
    transaction.revocationReason !== undefined ||
    transaction.isUpgraded === true
  )
    reject("Apple 交易已撤销或失效");
  if (
    !Number.isSafeInteger(transaction.purchaseDate) ||
    transaction.purchaseDate! < expected.createdAt.getTime() - CLOCK_SKEW_MS ||
    transaction.purchaseDate! > now + CLOCK_SKEW_MS
  )
    reject("Apple 购买时间不符合订单");
  if (
    !Number.isSafeInteger(transaction.signedDate) ||
    transaction.signedDate! < transaction.purchaseDate! ||
    transaction.signedDate! > now + CLOCK_SKEW_MS
  )
    reject("Apple 签名时间无效");
  if (
    transaction.expiresDate !== undefined &&
    (!Number.isSafeInteger(transaction.expiresDate) ||
      transaction.expiresDate <= now)
  )
    reject("Apple 交易已到期");
}
