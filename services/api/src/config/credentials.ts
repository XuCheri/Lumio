/**
 * 认证通过后要写入的凭证清单。启动不强制这些 key，
 * 下单 / 下载 / 三方登录时按组检查，缺什么就报什么。
 */

export type CredentialGroup = {
  id: string;
  label: string;
  keys: readonly string[];
};

export const CREDENTIAL_GROUPS = {
  apple_iap: {
    id: "apple_iap",
    label: "Apple IAP",
    keys: [
      "APPLE_IAP_BUNDLE_ID",
      "APPLE_IAP_ISSUER_ID",
      "APPLE_IAP_KEY_ID",
      "APPLE_IAP_PRIVATE_KEY",
      "APPLE_IAP_ENVIRONMENT",
    ],
  },
  wechat_pay: {
    id: "wechat_pay",
    label: "微信支付",
    keys: [
      "WECHAT_APP_ID",
      "WECHATPAY_MCH_ID",
      "WECHATPAY_SERIAL_NO",
      "WECHATPAY_PRIVATE_KEY",
      "WECHATPAY_API_V3_KEY",
      "WECHATPAY_NOTIFY_URL",
    ],
  },
  alipay: {
    id: "alipay",
    label: "支付宝",
    keys: [
      "ALIPAY_APP_ID",
      "ALIPAY_SELLER_ID",
      "ALIPAY_ENVIRONMENT",
      "ALIPAY_PRIVATE_KEY",
      "ALIPAY_PUBLIC_KEY",
      "ALIPAY_NOTIFY_URL",
    ],
  },
  storage: {
    id: "storage",
    label: "对象存储",
    keys: ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY"],
  },
  sms: {
    id: "sms",
    label: "短信网关",
    keys: ["SMS_GATEWAY_URL", "SMS_GATEWAY_TOKEN"],
  },
  apple_signin: {
    id: "apple_signin",
    label: "Sign in with Apple",
    keys: [
      "APPLE_CLIENT_ID",
      "APPLE_TEAM_ID",
      "APPLE_KEY_ID",
      "APPLE_PRIVATE_KEY",
    ],
  },
  wechat_oauth: {
    id: "wechat_oauth",
    label: "微信开放平台登录",
    keys: ["WECHAT_APP_ID", "WECHAT_APP_SECRET"],
  },
  qq_oauth: {
    id: "qq_oauth",
    label: "QQ 互联登录",
    keys: ["QQ_APP_ID", "QQ_APP_KEY"],
  },
} as const satisfies Record<string, CredentialGroup>;

function present(env: Record<string, unknown>, key: string): boolean {
  const value = env[key];
  return typeof value === "string" && value.trim().length > 0;
}

export function missingKeys(
  env: Record<string, unknown>,
  group: CredentialGroup,
): string[] {
  return group.keys.filter((key) => !present(env, key));
}

export function isGroupReady(
  env: Record<string, unknown>,
  group: CredentialGroup,
): boolean {
  return missingKeys(env, group).length === 0;
}

export function credentialMessage(label: string, missing: string[]): string {
  return `${label}凭证未配置：${missing.join("、")}。认证通过后写入环境变量即可开通。`;
}
