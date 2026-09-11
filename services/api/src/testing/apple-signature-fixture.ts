import { execFileSync } from "node:child_process";
import { createPrivateKey, sign, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Environment,
  SignedDataVerifier,
} from "@apple/app-store-server-library";
import { ConfigService } from "@nestjs/config";
import {
  AppleIapService,
  type AppleIapConfiguration,
} from "../commerce/apple-iap.service";

/** Ephemeral local CA, real X.509 chain and ES256 signatures. Never trusted by production. */
export function createAppleSignatureFixture() {
  const dir = mkdtempSync(join(tmpdir(), "lumio-apple-certs-"));
  const run = (...args: string[]) =>
    execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
  try {
    for (const name of ["root", "intermediate", "leaf"])
      run(
        "ecparam",
        "-name",
        "prime256v1",
        "-genkey",
        "-noout",
        "-out",
        `${name}.key`,
      );
    writeFileSync(
      join(dir, "root.cnf"),
      "[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=Lumio isolated Apple test root\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n",
    );
    run(
      "req",
      "-new",
      "-x509",
      "-key",
      "root.key",
      "-out",
      "root.pem",
      "-days",
      "2",
      "-config",
      "root.cnf",
      "-extensions",
      "v3",
    );
    writeFileSync(
      join(dir, "intermediate.cnf"),
      "basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n1.2.840.113635.100.6.2.1=DER:05:00\n",
    );
    writeFileSync(
      join(dir, "leaf.cnf"),
      "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n1.2.840.113635.100.6.11.1=DER:05:00\n",
    );
    for (const [name, parent, serial] of [
      ["intermediate", "root", "2"],
      ["leaf", "intermediate", "3"],
    ] as const) {
      run(
        "req",
        "-new",
        "-key",
        `${name}.key`,
        "-subj",
        `/CN=Lumio isolated ${name}`,
        "-out",
        `${name}.csr`,
      );
      run(
        "x509",
        "-req",
        "-in",
        `${name}.csr`,
        "-CA",
        `${parent}.pem`,
        "-CAkey",
        `${parent}.key`,
        "-set_serial",
        serial,
        "-out",
        `${name}.pem`,
        "-days",
        "2",
        "-extfile",
        `${name}.cnf`,
      );
    }
    const root = new X509Certificate(readFileSync(join(dir, "root.pem"))).raw;
    const intermediate = new X509Certificate(
      readFileSync(join(dir, "intermediate.pem")),
    ).raw;
    const leaf = new X509Certificate(readFileSync(join(dir, "leaf.pem"))).raw;
    const key = createPrivateKey(readFileSync(join(dir, "leaf.key")));
    return {
      root,
      intermediate,
      leaf,
      privateKey: key.export({ format: "pem", type: "pkcs8" }).toString(),
      sign(payload: object, header: object = {}) {
        const head = Buffer.from(
          JSON.stringify({
            alg: "ES256",
            x5c: [leaf, intermediate, root].map((cert) =>
              cert.toString("base64"),
            ),
            ...header,
          }),
        ).toString("base64url");
        const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
        const signature = sign("SHA256", Buffer.from(`${head}.${body}`), {
          key,
          dsaEncoding: "ieee-p1363",
        }).toString("base64url");
        return `${head}.${body}.${signature}`;
      },
      verifier(settings: AppleIapConfiguration) {
        // Only external revocation networking is omitted; certificate chain, dates, signatures,
        // bundle, environment and all application purchase checks remain real.
        return new SignedDataVerifier(
          [root],
          false,
          settings.environment,
          settings.bundleId,
          settings.appId,
        );
      },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function appleFixtureConfiguration(
  privateKey: string,
): Record<string, string> {
  return {
    NODE_ENV: "test",
    APPLE_IAP_BUNDLE_ID: "com.lumio.app",
    APPLE_IAP_ISSUER_ID: "11111111-1111-4111-8111-111111111111",
    APPLE_IAP_KEY_ID: "TESTKEY123",
    APPLE_IAP_PRIVATE_KEY: privateKey,
    APPLE_IAP_ENVIRONMENT: "sandbox",
  };
}

export class FixtureAppleIapService extends AppleIapService {
  constructor(
    config: ConfigService,
    private readonly certificates: ReturnType<
      typeof createAppleSignatureFixture
    >,
  ) {
    super(config);
  }
  protected override createVerifier(settings: AppleIapConfiguration) {
    return this.certificates.verifier(settings);
  }
}

export function applePurchasePayload(
  appAccountToken: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    transactionId: "2000000000000001",
    originalTransactionId: "2000000000000001",
    bundleId: "com.lumio.app",
    environment: Environment.SANDBOX,
    productId: "lumio.diamonds.30",
    appAccountToken,
    quantity: 1,
    type: "Consumable",
    inAppOwnershipType: "PURCHASED",
    transactionReason: "PURCHASE",
    purchaseDate: Date.now() - 1000,
    signedDate: Date.now(),
    ...overrides,
  };
}
