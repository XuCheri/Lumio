import {
  mockHomeFeed,
  mockDailyFreePool,
  mockPools,
  mockPosts,
  mockRelationship,
  mockWatermarkTemplates,
  mockEntitlements,
  mockWallet,
  mockUser,
  type HomeFeed,
  type GachaPool,
  type Post,
  type Relationship,
  type WatermarkTemplate,
  type Entitlement,
  type Wallet,
  type User,
  type AuthProvider,
} from "@lumio/shared";

/**
 * Mock API 服务 —— Phase 0 的「后端接缝」。
 * 现在返回本地 mock；接真实后端时，仅把这些函数换成对 services/api 的 HTTP 调用，
 * 上层 UI / TanStack Query 不变。函数签名即未来 OpenAPI 操作。
 */

const delay = (ms = 280) => new Promise((r) => setTimeout(r, ms));

// --- 鉴权校验（mock；规则将来由后端权威）-----------------------------------
const PHONE_RE = /^1[3-9]\d{9}$/;
const normPhone = (p: string) => p.replace(/\s+/g, "");
function assertPhone(phone: string) {
  if (!PHONE_RE.test(normPhone(phone))) throw new Error("请输入正确的手机号");
}
function assertCode(code: string) {
  if (!/^\d{4,6}$/.test(code.trim())) throw new Error("请输入 4–6 位验证码");
}
function assertPassword(pw: string) {
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,20}$/.test(pw)) throw new Error("密码需 8–20 位，且含字母和数字");
}
/** 以当前 mock 用户为模板造一个「登录后的用户」 */
function makeUser(patch: Partial<User> = {}): User {
  return { ...mockUser, ...patch };
}
const providerNickname: Record<"wechat" | "qq" | "apple", string> = {
  wechat: "微信用户 · 潮汐旅人",
  qq: "QQ 用户 · 潮汐旅人",
  apple: "Apple 用户",
};

export const api = {
  async getHomeFeed(): Promise<HomeFeed> {
    await delay();
    return mockHomeFeed;
  },
  async getDailyFreePool(): Promise<GachaPool> {
    await delay();
    return mockDailyFreePool;
  },
  async getPools(): Promise<GachaPool[]> {
    await delay();
    return mockPools;
  },
  async getPool(poolId: string): Promise<GachaPool | undefined> {
    await delay();
    return [mockDailyFreePool, ...mockPools].find((p) => p.id === poolId);
  },
  async getPosts(feed: Post["feed"] = "recommend"): Promise<Post[]> {
    await delay();
    return mockPosts.filter((p) => feed === "recommend" || p.feed === feed);
  },
  async getRelationship(): Promise<Relationship> {
    await delay();
    return mockRelationship;
  },
  async getWatermarkTemplates(): Promise<WatermarkTemplate[]> {
    await delay();
    return mockWatermarkTemplates;
  },
  async getEntitlements(): Promise<Entitlement[]> {
    await delay();
    return mockEntitlements;
  },
  async getWallet(): Promise<Wallet> {
    await delay();
    return mockWallet;
  },
  async getMe(): Promise<User> {
    await delay();
    return mockUser;
  },

  // --- 鉴权（mock；接后端时换成对应 OpenAPI 操作）-------------------------
  async sendOtp(phone: string, _scene: "login" | "register" | "reset" | "bind"): Promise<{ sent: true }> {
    assertPhone(phone);
    await delay(400);
    return { sent: true };
  },
  async loginByPassword(phone: string, password: string): Promise<User> {
    assertPhone(phone);
    if (!password) throw new Error("请输入密码");
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async loginByOtp(phone: string, code: string): Promise<User> {
    assertPhone(phone);
    assertCode(code);
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async register(phone: string, code: string, password: string): Promise<User> {
    assertPhone(phone);
    assertCode(code);
    assertPassword(password);
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async resetPassword(phone: string, code: string, password: string): Promise<{ ok: true }> {
    assertPhone(phone);
    assertCode(code);
    assertPassword(password);
    await delay();
    return { ok: true };
  },
  async loginByProvider(
    provider: "wechat" | "qq" | "apple",
  ): Promise<{ user: User; needsBind: boolean }> {
    await delay(600);
    // mock：微信首登要求补绑手机号；QQ/Apple 直接进
    const needsBind = provider === "wechat";
    const providers: AuthProvider[] = [provider];
    return { user: makeUser({ nickname: providerNickname[provider], authProviders: providers }), needsBind };
  },
  async bindPhone(phone: string, code: string): Promise<User> {
    assertPhone(phone);
    assertCode(code);
    await delay();
    return makeUser({ authProviders: ["wechat", "phone_otp"] });
  },

  // --- 账号管理（mock）---------------------------------------------------
  async changePassword(oldPassword: string, newPassword: string): Promise<{ ok: true }> {
    if (!oldPassword) throw new Error("请输入原密码");
    assertPassword(newPassword);
    await delay();
    return { ok: true };
  },
  async changePhone(newPhone: string, code: string): Promise<User> {
    assertPhone(newPhone);
    assertCode(code);
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async bindProvider(_provider: "wechat" | "qq" | "apple"): Promise<{ ok: true }> {
    await delay(500);
    return { ok: true };
  },
  async unbindProvider(_provider: "wechat" | "qq" | "apple"): Promise<{ ok: true }> {
    await delay();
    return { ok: true };
  },
  async deleteAccount(): Promise<{ ok: true }> {
    await delay();
    return { ok: true };
  },
};

export type Api = typeof api;
