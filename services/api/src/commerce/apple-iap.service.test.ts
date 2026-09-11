import assert from "node:assert/strict";
import {
  createPublicKey,
  randomUUID,
  verify,
  X509Certificate,
} from "node:crypto";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  Environment,
  SignedDataVerifier,
  VerificationException,
  VerificationStatus,
} from "@apple/app-store-server-library";
import {
  AppleIapService,
  type AppleIapConfiguration,
  type ApplePurchaseExpectation,
} from "./apple-iap.service";
import { APPLE_ROOT_CERTIFICATES } from "./apple-root-certificates";
import {
  appleFixtureConfiguration,
  applePurchasePayload,
  createAppleSignatureFixture,
  FixtureAppleIapService,
} from "../testing/apple-signature-fixture";

test("Apple signed transactions: cryptographic trust, purchase binding and external failures", async (t) => {
  const certificates = createAppleSignatureFixture();
  const values = appleFixtureConfiguration(certificates.privateKey);
  const config = new ConfigService(values);
  const service = () => new FixtureAppleIapService(config, certificates);
  const expected: ApplePurchaseExpectation = {
    transactionId: "2000000000000001",
    productId: "lumio.diamonds.30",
    appAccountToken: randomUUID(),
    createdAt: new Date(Date.now() - 2000),
    kind: "topup",
  };
  let response = () =>
    Response.json({
      signedTransactionInfo: certificates.sign(
        applePurchasePayload(expected.appAccountToken),
      ),
    });
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      calls++;
      assert.equal(
        String(url),
        `https://api.storekit-sandbox.itunes.apple.com/inApps/v1/transactions/${expected.transactionId}`,
      );
      assert.equal(init?.redirect, "error");
      assert.ok(init?.signal instanceof AbortSignal);
      const token = new Headers(init?.headers).get("authorization")!.slice(7);
      const [header, body, signature] = token.split(".");
      assert.ok(header && body && signature);
      assert.equal(
        JSON.parse(Buffer.from(body, "base64url").toString()).bid,
        "com.lumio.app",
      );
      assert.ok(
        verify(
          "SHA256",
          Buffer.from(`${header}.${body}`),
          {
            key: createPublicKey(certificates.privateKey),
            dsaEncoding: "ieee-p1363",
          },
          Buffer.from(signature, "base64url"),
        ),
      );
      return response();
    },
  );
  await t.test(
    "actual local ES256 chain succeeds and production Apple roots reject that same test CA",
    async () => {
      const verified = await service().verify(expected);
      assert.equal(verified.transactionId, expected.transactionId);
      await assert.rejects(
        new AppleIapService(config).verify(expected),
        BadRequestException,
      );
      for (const raw of APPLE_ROOT_CERTIFICATES) {
        const root = new X509Certificate(raw);
        assert.ok(root.ca && root.verify(root.publicKey));
        assert.match(root.subject, /Apple/);
      }
    },
  );
  await t.test(
    "tampered payload, invalid algorithm, incomplete chain and expired certificates fail signature verification",
    async () => {
      const valid = certificates.sign(
        applePurchasePayload(expected.appAccountToken),
      );
      const parts = valid.split(".");
      parts[1] = Buffer.from(
        JSON.stringify(
          applePurchasePayload(expected.appAccountToken, {
            productId: "forged",
          }),
        ),
      ).toString("base64url");
      const receipts = [
        parts.join("."),
        certificates.sign(applePurchasePayload(expected.appAccountToken), {
          alg: "none",
        }),
        certificates.sign(applePurchasePayload(expected.appAccountToken), {
          x5c: [],
        }),
        certificates.sign(
          applePurchasePayload(expected.appAccountToken, {
            signedDate: Date.now() + 7 * 86_400_000,
          }),
        ),
      ];
      for (const signedTransactionInfo of receipts) {
        response = () => Response.json({ signedTransactionInfo });
        await assert.rejects(service().verify(expected), /签名或应用环境/);
      }
    },
  );
  await t.test(
    "signed but wrong bundle, environment, product, transaction or account cannot fulfill",
    async () => {
      for (const change of [
        { bundleId: "com.other.app" },
        { environment: Environment.PRODUCTION },
        { productId: "lumio.diamonds.6" },
        { transactionId: "2000000000000002" },
        { appAccountToken: randomUUID() },
        { appAccountToken: undefined },
      ]) {
        response = () =>
          Response.json({
            signedTransactionInfo: certificates.sign(
              applePurchasePayload(expected.appAccountToken, change),
            ),
          });
        await assert.rejects(service().verify(expected), BadRequestException);
      }
    },
  );
  await t.test(
    "revoked, family-shared, repeated-quantity, renewal, upgraded and invalid-date purchases are rejected",
    async () => {
      for (const change of [
        { revocationDate: Date.now() },
        { revocationReason: 0 },
        { inAppOwnershipType: "FAMILY_SHARED" },
        { quantity: 2 },
        { quantity: undefined },
        { type: "Auto-Renewable Subscription" },
        { transactionReason: "RENEWAL" },
        { isUpgraded: true },
        { purchaseDate: Date.now() - 86_400_000 },
        { purchaseDate: Date.now() + 300_000 },
        { purchaseDate: undefined },
        { signedDate: undefined },
        { expiresDate: Date.now() - 1 },
      ]) {
        response = () =>
          Response.json({
            signedTransactionInfo: certificates.sign(
              applePurchasePayload(expected.appAccountToken, change),
            ),
          });
        await assert.rejects(service().verify(expected), BadRequestException);
      }
    },
  );
  await t.test(
    "non-renewing membership has a distinct product type and uppercase UUID is equivalent",
    async () => {
      response = () =>
        Response.json({
          signedTransactionInfo: certificates.sign(
            applePurchasePayload(expected.appAccountToken.toUpperCase(), {
              type: "Non-Renewing Subscription",
              productId: "lumio.membership.monthly",
            }),
          ),
        });
      await service().verify({
        ...expected,
        kind: "membership",
        productId: "lumio.membership.monthly",
      });
    },
  );
  await t.test(
    "network failures and malformed or oversized upstream responses stay retryable and disclose no key",
    async () => {
      for (const result of [
        () => {
          throw new Error("connection failed");
        },
        () => new Response("", { status: 401 }),
        () => new Response("", { status: 429 }),
        () => new Response("", { status: 503 }),
        () => new Response("not-json"),
        () => Response.json({}),
        () => Response.json({ signedTransactionInfo: "x".repeat(130 * 1024) }),
      ]) {
        response = result;
        await assert.rejects(
          service().verify(expected),
          ServiceUnavailableException,
        );
      }
      response = () => new Response("", { status: 404 });
      await assert.rejects(service().verify(expected), /交易不存在/);
    },
  );
  await t.test(
    "OCSP unavailability stays retryable; revoked certificate failure remains final",
    async () => {
      response = () =>
        Response.json({
          signedTransactionInfo: certificates.sign(
            applePurchasePayload(expected.appAccountToken),
          ),
        });
      for (const status of [
        VerificationStatus.RETRYABLE_VERIFICATION_FAILURE,
        VerificationStatus.VERIFICATION_FAILURE,
      ]) {
        let checked = 0;
        class RevocationVerifier extends SignedDataVerifier {
          protected override async checkOCSPStatus() {
            checked++;
            throw new VerificationException(status);
          }
        }
        class OnlineService extends AppleIapService {
          protected override createVerifier(settings: AppleIapConfiguration) {
            return new RevocationVerifier(
              [certificates.root],
              true,
              settings.environment,
              settings.bundleId,
            );
          }
        }
        await assert.rejects(
          new OnlineService(config).verify(expected),
          status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE
            ? ServiceUnavailableException
            : BadRequestException,
        );
        assert.ok(checked > 0);
      }
    },
  );
  await t.test(
    "explicit environment, production app ID and usable EC key are required without contacting Apple",
    async () => {
      const before = calls;
      for (const changes of [
        { APPLE_IAP_ENVIRONMENT: "" },
        { APPLE_IAP_ENVIRONMENT: "local-testing" },
        { APPLE_IAP_ENVIRONMENT: "Production" },
        { APPLE_IAP_ENVIRONMENT: "production" },
        { APPLE_IAP_ENVIRONMENT: "production", APPLE_IAP_APP_ID: "0" },
        { APPLE_IAP_PRIVATE_KEY: "invalid key" },
      ]) {
        const app = new AppleIapService(
          new ConfigService({ ...values, ...changes }),
        );
        assert.equal(app.status().ready, false);
        await assert.rejects(app.verify(expected), ServiceUnavailableException);
      }
      const app = new AppleIapService(
        new ConfigService({
          ...values,
          APPLE_IAP_ENVIRONMENT: "production",
          APPLE_IAP_APP_ID: "123456789",
        }),
      );
      assert.equal(app.configuration().environment, Environment.PRODUCTION);
      assert.equal(app.configuration().appId, 123456789);
      await assert.rejects(
        service().verify({ ...expected, transactionId: "../1" }),
        BadRequestException,
      );
      assert.equal(calls, before);
    },
  );
});
