import { smsConfiguration } from "./sms";

const MIN_SECRET_LENGTH = 32;

const DEV_DEFAULTS = {
  JWT_ACCESS_SECRET: "lumio-dev-access-secret-change-me-now",
  JWT_REFRESH_SECRET: "lumio-dev-refresh-secret-change-me-now",
  OTP_SECRET: "lumio-dev-otp-secret-change-me-right-now",
} as const;

function optionalString(
  env: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = env[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function requireSecret(env: Record<string, unknown>, key: string): string {
  const value = optionalString(env, key);
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new Error(`${key} 必须至少 ${MIN_SECRET_LENGTH} 个字符`);
  }
  return value;
}

function requireUrl(env: Record<string, unknown>, key: string): string {
  const value = optionalString(env, key);
  if (!value) throw new Error(`${key} 未配置`);
  try {
    return new URL(value).toString();
  } catch {
    throw new Error(`${key} 必须是有效 URL`);
  }
}

/** 启动期环境校验：生产环境拒绝弱密钥、缺失数据库或短信通道。 */
export function validateEnvironment(
  source: Record<string, unknown>,
): Record<string, unknown> {
  const env = { ...source };
  const production = optionalString(env, "NODE_ENV") === "production";
  const proxyHops = optionalString(env, "TRUST_PROXY_HOPS") ?? "0";
  if (!["0", "1"].includes(proxyHops)) {
    throw new Error("TRUST_PROXY_HOPS 仅允许 0 或 1");
  }
  env.TRUST_PROXY_HOPS = proxyHops;

  if (!production) {
    env.JWT_ACCESS_SECRET ??=
      optionalString(env, "JWT_SECRET") ?? DEV_DEFAULTS.JWT_ACCESS_SECRET;
    env.JWT_REFRESH_SECRET ??= DEV_DEFAULTS.JWT_REFRESH_SECRET;
    env.OTP_SECRET ??= DEV_DEFAULTS.OTP_SECRET;
  }

  const accessSecret = requireSecret(env, "JWT_ACCESS_SECRET");
  const refreshSecret = requireSecret(env, "JWT_REFRESH_SECRET");
  requireSecret(env, "OTP_SECRET");

  if (accessSecret === refreshSecret) {
    throw new Error("JWT_ACCESS_SECRET 与 JWT_REFRESH_SECRET 必须不同");
  }

  if (production) {
    requireUrl(env, "DATABASE_URL");
    const corsOrigins = optionalString(env, "CORS_ORIGINS");
    if (!corsOrigins) throw new Error("CORS_ORIGINS 未配置");
    for (const origin of corsOrigins.split(",")) {
      try {
        new URL(origin.trim());
      } catch {
        throw new Error("CORS_ORIGINS 必须是逗号分隔的有效 URL");
      }
    }
  }

  smsConfiguration(env);

  const port = Number(optionalString(env, "PORT") ?? "3001");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT 必须是 1–65535 的整数");
  }
  env.PORT = String(port);

  return env;
}
