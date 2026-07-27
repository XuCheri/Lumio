import {
  mockHomeFeed,
  mockDailyFreePool,
  mockPools,
  mockPosts,
  mockRelationship,
  mockWatermarkTemplates,
  mockWatermarkFlows,
  mockEntitlements,
  mockWallet,
  mockUser,
  mockCreators,
  assertPhone,
  assertCode,
  assertPassword,
  type HomeFeed,
  type GachaPool,
  type Post,
  type Relationship,
  type WatermarkTemplate,
  type WatermarkFlow,
  type SlotValues,
  type Entitlement,
  type Wallet,
  type User,
  type Creator,
  type AuthProvider,
} from "@lumio/shared";

import { renderFlowToDataURL } from "@/lib/watermark/render-canvas";
import { withLocalGachaAssets } from "@/lib/gacha-assets";

import { USE_REAL_API, clearTokens, http, setTokens } from "./http";

/**
 * API 服务 —— 后端接缝。
 * 设了 EXPO_PUBLIC_API_BASE → 鉴权走真实 services/api(/api/auth/*);否则回退本地 mock。
 * 其余业务接口(奖池/社区等)暂仍 mock,随后端 M2+ 逐模块切换。
 */

const delay = (ms = 280) => new Promise((r) => setTimeout(r, ms));

// 后端返回的用户结构 → 前端 User
type ApiUser = { id: string; phone: string | null; nickname: string; avatarUrl: string | null; level: number; ageVerified: boolean; isCreator: boolean };
type ApiAuth = { user: ApiUser; accessToken: string; refreshToken: string };
function fromApiUser(u: ApiUser): User {
  return {
    id: u.id,
    nickname: u.nickname,
    avatarUrl: u.avatarUrl ?? mockUser.avatarUrl,
    level: u.level,
    isCreator: u.isCreator,
    ageVerified: u.ageVerified,
    authProviders: ["phone_otp"],
  };
}

// 校验函数下沉到 @lumio/shared（assertPhone/assertCode/assertPassword，FE/BE 共用）。
/** 以当前 mock 用户为模板造一个「登录后的用户」 */
function makeUser(patch: Partial<User> = {}): User {
  return { ...mockUser, ...patch };
}
const providerNickname: Record<"wechat" | "qq" | "apple", string> = {
  wechat: "微信用户 · 潮汐旅人",
  qq: "QQ 用户 · 潮汐旅人",
  apple: "Apple 用户",
};

// mock 领域数据保持平台无关；移动端在 API 接缝统一叠加本地预览素材。
const localPools = mockPools.map(withLocalGachaAssets);
const localDailyFreePool = withLocalGachaAssets(mockDailyFreePool);
const localHomeFeed: HomeFeed = { ...mockHomeFeed, featuredPools: localPools };

export const api = {
  async getHomeFeed(): Promise<HomeFeed> {
    await delay();
    return localHomeFeed;
  },
  async getDailyFreePool(): Promise<GachaPool> {
    await delay();
    return localDailyFreePool;
  },
  async getPools(): Promise<GachaPool[]> {
    await delay();
    return localPools;
  },
  async getCreators(): Promise<Creator[]> {
    await delay();
    return mockCreators;
  },
  async getPool(poolId: string): Promise<GachaPool | undefined> {
    await delay();
    return [localDailyFreePool, ...localPools].find((p) => p.id === poolId);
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
  async getWatermarkFlows(): Promise<WatermarkFlow[]> {
    await delay();
    return mockWatermarkFlows;
  },
  /**
   * 一键套用（后端接缝）：正式版为 POST /watermark/exports —— 流程 JSON 不下发，
   * 服务端重放 + 嵌隐形溯源盲水印后回成品 URL（防白嫖第 0 层，方案 §5.2）。
   * MVP 在 H5 本地渲染，但 UI 只许走本接缝，保证二期切服务端时 UI 不动。
   */
  async applyWatermarkFlow(
    flow: WatermarkFlow,
    slotValues: SlotValues,
    targetSize: { width: number; height: number },
    opts?: { maxArea?: number },
  ): Promise<{ url: string; width: number; height: number }> {
    return renderFlowToDataURL(flow, slotValues, targetSize, opts);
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
    if (USE_REAL_API) {
      await http("/auth/otp/send", { method: "POST", body: { phone } });
      return { sent: true };
    }
    await delay(400);
    return { sent: true };
  },
  async loginByPassword(phone: string, password: string): Promise<User> {
    assertPhone(phone);
    if (!password) throw new Error("请输入密码");
    if (USE_REAL_API) {
      const r = await http<ApiAuth>("/auth/login", { method: "POST", body: { phone, password } });
      setTokens(r.accessToken, r.refreshToken);
      return fromApiUser(r.user);
    }
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async loginByOtp(phone: string, code: string): Promise<User> {
    assertPhone(phone);
    assertCode(code);
    if (USE_REAL_API) {
      const r = await http<ApiAuth>("/auth/otp/login", { method: "POST", body: { phone, code } });
      setTokens(r.accessToken, r.refreshToken);
      return fromApiUser(r.user);
    }
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async register(phone: string, code: string, password: string): Promise<User> {
    assertPhone(phone);
    assertCode(code);
    assertPassword(password);
    if (USE_REAL_API) {
      const r = await http<ApiAuth>("/auth/register", { method: "POST", body: { phone, code, password } });
      setTokens(r.accessToken, r.refreshToken);
      return fromApiUser(r.user);
    }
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
    if (USE_REAL_API) {
      await http("/auth/account", { method: "DELETE", auth: true });
      clearTokens();
      return { ok: true };
    }
    await delay();
    return { ok: true };
  },
  /** 登出:清本地 token(真实模式顺带通知后端,失败忽略)。 */
  async logout(): Promise<void> {
    if (USE_REAL_API) {
      try {
        await http("/auth/logout", { method: "POST", auth: true });
      } catch {
        /* 忽略:登出以本地清除为准 */
      }
      clearTokens();
    }
  },
};

export type Api = typeof api;
