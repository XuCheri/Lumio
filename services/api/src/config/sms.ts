export const SMS_CONFIGURATION_KEYS = [
  "NODE_ENV",
  "SMS_PROVIDER",
  "SMS_TIMEOUT_MS",
  "SMS_GATEWAY_TIMEOUT_MS",
  "SMS_GATEWAY_URL",
  "SMS_GATEWAY_TOKEN",
  "SMS_ALIYUN_ACCESS_KEY_ID",
  "SMS_ALIYUN_ACCESS_KEY_SECRET",
  "SMS_ALIYUN_SECURITY_TOKEN",
  "SMS_ALIYUN_SIGN_NAME",
  "SMS_ALIYUN_TEMPLATE_CODE",
] as const;

export type SmsConfiguration =
  | { provider: "mock" }
  | { provider: "gateway"; url: string; token: string; timeoutMs: number }
  | {
      provider: "aliyun";
      accessKeyId: string;
      accessKeySecret: string;
      securityToken?: string;
      signName: string;
      templateCode: string;
      timeoutMs: number;
    };

export class SmsConfigurationError extends Error {
  constructor(readonly keys: string[]) {
    super(`短信配置缺失或无效：${keys.join("、")}`);
  }
}

/** One resolver for startup, dispatch and readiness; errors contain key names only. */
export function smsConfiguration(
  env: Record<string, unknown>,
): SmsConfiguration {
  const value = (key: string) =>
    typeof env[key] === "string" ? (env[key] as string).trim() : "";
  const production = value("NODE_ENV") === "production";
  const aliyunConfigured = SMS_CONFIGURATION_KEYS.some(
    (key) => key.startsWith("SMS_ALIYUN_") && value(key),
  );
  const provider =
    value("SMS_PROVIDER") ||
    (aliyunConfigured
      ? ""
      : value("SMS_GATEWAY_URL") || value("SMS_GATEWAY_TOKEN") || production
        ? "gateway"
        : "mock");
  if (!["mock", "gateway", "aliyun"].includes(provider))
    throw new SmsConfigurationError(["SMS_PROVIDER"]);
  if (provider === "mock") {
    if (production) throw new SmsConfigurationError(["SMS_PROVIDER"]);
    return { provider };
  }
  const timeoutKey = value("SMS_TIMEOUT_MS")
    ? "SMS_TIMEOUT_MS"
    : "SMS_GATEWAY_TIMEOUT_MS";
  const timeoutMs = Number(value(timeoutKey) || "5000");
  const invalid: string[] = [];
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30000)
    invalid.push(timeoutKey);
  const required = (key: string) => {
    const result = value(key);
    if (!result) invalid.push(key);
    return result;
  };
  if (provider === "aliyun") {
    const accessKeyId = required("SMS_ALIYUN_ACCESS_KEY_ID"),
      accessKeySecret = required("SMS_ALIYUN_ACCESS_KEY_SECRET");
    const signName = required("SMS_ALIYUN_SIGN_NAME"),
      templateCode = required("SMS_ALIYUN_TEMPLATE_CODE");
    if (templateCode && !/^SMS_[A-Za-z0-9]+$/.test(templateCode))
      invalid.push("SMS_ALIYUN_TEMPLATE_CODE");
    if (invalid.length) throw new SmsConfigurationError(invalid);
    return {
      provider,
      accessKeyId,
      accessKeySecret,
      signName,
      templateCode,
      securityToken: value("SMS_ALIYUN_SECURITY_TOKEN") || undefined,
      timeoutMs,
    };
  }
  const url = required("SMS_GATEWAY_URL"),
    token = required("SMS_GATEWAY_TOKEN");
  if (url) {
    try {
      const parsed = new URL(url);
      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password ||
        parsed.hash
      )
        throw new Error();
    } catch {
      invalid.push("SMS_GATEWAY_URL");
    }
  }
  if (production && token && token.length < 32)
    invalid.push("SMS_GATEWAY_TOKEN");
  if (invalid.length) throw new SmsConfigurationError(invalid);
  return { provider: "gateway", url, token, timeoutMs };
}

export function smsConfigurationStatus(env: Record<string, unknown>) {
  try {
    const config = smsConfiguration(env);
    return {
      ready: config.provider !== "mock",
      missing: config.provider === "mock" ? ["SMS_PROVIDER"] : [],
    };
  } catch (error) {
    if (error instanceof SmsConfigurationError)
      return { ready: false, missing: error.keys };
    throw error;
  }
}
