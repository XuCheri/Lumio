import { CREDENTIAL_GROUPS } from "../config/credentials";

/** 集成测试只接受显式指定的专用库，避免沿用开发或生产 DATABASE_URL。 */
export function requireTestDatabaseUrl(value: string | undefined): string {
  if (!value)
    throw new Error(
      "请设置专用测试库 TEST_DATABASE_URL；不会回退 DATABASE_URL",
    );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL 必须是有效的 PostgreSQL URL");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !/^\/lumio_test(?:_[a-z0-9_]+)?$/.test(url.pathname)
  ) {
    throw new Error(
      "集成测试数据库名必须为 lumio_test 或 lumio_test_*，且使用 PostgreSQL",
    );
  }
  return value;
}

export function postgresIntegrationEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.RUN_PG_INTEGRATION !== "1") return false;
  const databaseUrl = requireTestDatabaseUrl(env.TEST_DATABASE_URL);
  if (env.NODE_ENV !== "test" || env.DATABASE_URL !== databaseUrl) {
    throw new Error(
      "请通过 test:integration 运行；需要 test 环境且 DATABASE_URL 与 TEST_DATABASE_URL 一致",
    );
  }
  return true;
}

export function isolatedTestEnvironment(
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const databaseUrl = requireTestDatabaseUrl(source.TEST_DATABASE_URL);
  const disabledCredentials = Object.fromEntries(
    Object.values(CREDENTIAL_GROUPS).flatMap((group) =>
      group.keys.map((key) => [key, ""]),
    ),
  );
  return {
    ...source,
    ...disabledCredentials,
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    TEST_DATABASE_URL: databaseUrl,
    RUN_PG_INTEGRATION: "1",
    JWT_ACCESS_SECRET: "lumio-integration-access-secret-local-only",
    JWT_REFRESH_SECRET: "lumio-integration-refresh-secret-local-only",
    OTP_SECRET: "lumio-integration-otp-secret-local-only",
    SMS_PROVIDER: "mock",
    SMS_TIMEOUT_MS: "",
    SMS_GATEWAY_URL: "",
    SMS_GATEWAY_TOKEN: "",
    SMS_GATEWAY_TIMEOUT_MS: "",
    SMS_ALIYUN_ACCESS_KEY_ID: "",
    SMS_ALIYUN_ACCESS_KEY_SECRET: "",
    SMS_ALIYUN_SIGN_NAME: "",
    SMS_ALIYUN_TEMPLATE_CODE: "",
    SMS_ALIYUN_SECURITY_TOKEN: "",
    WEBSITE_ALIPAY_ENABLED: "false",
    WEBSITE_PUBLICATION_PRICE_FEN: "",
    WEBSITE_ALIPAY_APP_ID: "",
    WEBSITE_ALIPAY_SELLER_ID: "",
    WEBSITE_ALIPAY_ENVIRONMENT: "",
    WEBSITE_ALIPAY_PRIVATE_KEY: "",
    WEBSITE_ALIPAY_PUBLIC_KEY: "",
    WEBSITE_ALIPAY_NOTIFY_URL: "",
    WEBSITE_ALIPAY_RETURN_URL: "",
    WEBSITE_ALIPAY_PC_ENABLED: "",
    WEBSITE_ALIPAY_WAP_ENABLED: "",
    // 签名是本地运算；独立假配置用于验证权益，不连接真实存储或继承本机凭证。
    S3_ENDPOINT: "http://127.0.0.1:9",
    S3_BUCKET: "lumio-test",
    S3_ACCESS_KEY: "lumio-test-access",
    S3_SECRET_KEY: "lumio-test-storage-secret-local-only",
    S3_REGION: "us-east-1",
    S3_ADDRESSING_STYLE: "path",
    S3_PUBLIC_ENDPOINT: "",
    S3_PUBLIC_ADDRESSING_STYLE: "",
    APPLE_IAP_ENVIRONMENT: "sandbox",
    APPLE_IAP_APP_ID: "",
    CORS_ORIGINS: "http://127.0.0.1",
    ADMIN_ORIGINS: "http://127.0.0.1:3002",
    WATERMARK_WORKER_TOKEN: "",
    PORT: "3001",
  };
}
