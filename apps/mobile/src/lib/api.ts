import {
  PoolCollectionPage,
  PoolCollectionState,
  type PoolCollectionQuery,
  CatalogHome,
  PublicHomeAds,
  DrawRequest,
  DrawResponse,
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
  type AuthSession,
  type AuthUser,
  type DrawMode,
  type PoolProgressView,
  type MembershipView,
  type BondView,
  type RelationshipType,
  AuthUser as AuthUserSchema,
  UpdateProfileInput,
  schema as sharedSchema,
  LedgerPage as LedgerPageSchema,
  OwnedAsset as OwnedAssetSchema,
  PoolProgressView as PoolProgressViewSchema,
  MembershipView as MembershipViewSchema,
  BondView as BondViewSchema,
  DrawHistoryPage as DrawHistoryPageSchema,
  CommerceStatus as CommerceStatusSchema,
  CommerceSku as CommerceSkuSchema,
  RecoverAppleInput,
  AlipayOrderInput,
  AlipayPrepared,
  AlipayPending,
  OrderView as OrderViewSchema,
  EntitlementDownload as EntitlementDownloadSchema,
  type CommerceStatus,
  type OrderView,
  type PaymentChannel,
} from "@lumio/shared";

import { renderFlowToDataURL } from "@/lib/watermark/render-canvas";
import { withLocalGachaAssets } from "@/lib/gacha-assets";

import { USE_REAL_API, API_BASE, authClient, http } from "./http";
import { resolveProfileAvatarUrl } from "./api-media";
import { nextIdempotencyKey } from "./account-query";

/**
 * API 服务 —— 后端接缝。
 * 设了 EXPO_PUBLIC_API_BASE → 鉴权、目录、账户与抽卡走真实 services/api；
 * 否则回退本地 mock。其余业务接口（社区等）随后端模块逐步切换。
 */

const delay = (ms = 280) => new Promise((r) => setTimeout(r, ms));

// 共享鉴权用户结构 → 移动端领域 User
export function fromApiUser(u: AuthUser): User {
  return {
    id: u.id,
    nickname: u.nickname,
    avatarUrl: u.avatarUrl
      ? resolveProfileAvatarUrl(u.avatarUrl, API_BASE)
      : undefined,
    bio: u.bio ?? null,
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

async function getCatalogHome(): Promise<HomeFeed> {
  return CatalogHome.parse(await http<unknown>("/catalog/home"));
}

async function getCatalogPool(poolId: string): Promise<GachaPool> {
  return sharedSchema.GachaPool.parse(
    await http<unknown>(`/catalog/pools/${encodeURIComponent(poolId)}`),
  );
}

export const api = {
  async getPoolCollections(query: PoolCollectionQuery, signal?: AbortSignal) {
    return PoolCollectionPage.parse(await http(`/me/collections?kind=${query.kind}&page=${query.page}&pageSize=${query.pageSize}`, { auth: true, signal }));
  },
  async getPoolCollectionState(poolId: string, signal?: AbortSignal) {
    return PoolCollectionState.parse(await http(`/me/collections/${encodeURIComponent(poolId)}`, { auth: true, signal }));
  },
  async setPoolFavorite(poolId: string, favorite: boolean) {
    return PoolCollectionState.parse(await http(`/me/collections/${encodeURIComponent(poolId)}/favorite`, { method: "PUT", auth: true, body: { favorite } }));
  },
  async recordPoolView(poolId: string) {
    return PoolCollectionState.parse(await http(`/me/collections/${encodeURIComponent(poolId)}/view`, { method: "POST", auth: true, body: {} }));
  },
  async getHomeAdvertisements(): Promise<
    PublicHomeAds & { requestStartedAt: number }
  > {
    const requestStartedAt = performance.now();
    const feed = USE_REAL_API
      ? PublicHomeAds.parse(await http<unknown>("/catalog/home-ads"))
      : { items: [], serverTime: new Date().toISOString() };
    return { ...feed, requestStartedAt };
  },
  async getHomeFeed(): Promise<HomeFeed> {
    if (USE_REAL_API) return getCatalogHome();
    await delay();
    return localHomeFeed;
  },
  async getDailyFreePool(): Promise<GachaPool | undefined> {
    if (USE_REAL_API) {
      const { dailyFreePoolId } = await getCatalogHome();
      return dailyFreePoolId ? getCatalogPool(dailyFreePoolId) : undefined;
    }
    await delay();
    return localDailyFreePool;
  },
  async getPools(): Promise<GachaPool[]> {
    if (USE_REAL_API) {
      return sharedSchema.GachaPool.array().parse(await http<unknown>("/catalog/pools"));
    }
    await delay();
    return localPools;
  },
  async getCreators(): Promise<Creator[]> {
    if (USE_REAL_API) {
      return sharedSchema.Creator.array().parse(await http<unknown>("/catalog/creators"));
    }
    await delay();
    return mockCreators;
  },
  async getPool(poolId: string): Promise<GachaPool | undefined> {
    if (USE_REAL_API) return getCatalogPool(poolId);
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
    if (USE_REAL_API) return [];
    await delay();
    return mockWatermarkTemplates;
  },
  async getWatermarkFlows(): Promise<WatermarkFlow[]> {
    if (USE_REAL_API) return [];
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
    if (USE_REAL_API) {
      return sharedSchema.Entitlement.array().parse(
        await http<unknown>("/me/entitlements", { auth: true }),
      );
    }
    await delay();
    return mockEntitlements;
  },
  async getWallet(): Promise<Wallet> {
    if (USE_REAL_API) {
      // 服务端额外返回 updatedAt；移动端当前不展示，Wallet.parse 会安全忽略它。
      return sharedSchema.Wallet.parse(await http<unknown>("/me/wallet", { auth: true }));
    }
    await delay();
    return mockWallet;
  },
  async getLedger(
    options: { limit?: number; cursor?: string } = {},
  ): Promise<ReturnType<typeof LedgerPageSchema.parse>> {
    if (USE_REAL_API) {
      const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 20)));
      const query = [`limit=${limit}`];
      if (options.cursor) query.push(`cursor=${encodeURIComponent(options.cursor)}`);
      return LedgerPageSchema.parse(
        await http<unknown>(`/me/ledger?${query.join("&")}`, { auth: true }),
      );
    }
    await delay();
    return { items: [], nextCursor: null };
  },
  async getAssets(): Promise<ReturnType<typeof OwnedAssetSchema.parse>[]> {
    if (USE_REAL_API) {
      return OwnedAssetSchema.array().parse(
        await http<unknown>("/me/assets", { auth: true }),
      );
    }
    await delay();
    return [];
  },
  async getMe(): Promise<User> {
    if (USE_REAL_API) {
      return fromApiUser(await this.getAuthProfile());
    }
    await delay();
    return mockUser;
  },
  async getAuthProfile(): Promise<AuthUser> {
    return AuthUserSchema.parse(await http<unknown>("/auth/me", { auth: true }));
  },

  async updateProfile(
    input: UpdateProfileInput,
    currentUser: User,
    localAvatar?: string,
  ): Promise<User> {
    const body = UpdateProfileInput.parse(input);
    if (USE_REAL_API) {
      const user = AuthUserSchema.parse(
        await http<unknown>("/auth/me", {
          method: "PATCH",
          body,
          auth: true,
        }),
      );
      return fromApiUser(user);
    }
    await delay();
    return {
      ...currentUser,
      nickname: body.nickname,
      bio: body.bio === undefined ? currentUser.bio : body.bio || null,
      avatarUrl:
        body.avatarId === null
          ? undefined
          : (localAvatar ?? currentUser.avatarUrl),
    };
  },

  async draw(input: {
    poolId: string;
    poolVersionId: string;
    mode: DrawMode;
  }): Promise<ReturnType<typeof DrawResponse.parse>> {
    const body = DrawRequest.parse({
      poolId: input.poolId,
      poolVersionId: input.poolVersionId,
      mode: input.mode,
      idempotencyKey: nextIdempotencyKey("draw"),
    });
    return DrawResponse.parse(
      await http<unknown>("/gacha/draw", { method: "POST", body, auth: true }),
    );
  },

  async getPoolProgress(poolId: string): Promise<PoolProgressView> {
    return PoolProgressViewSchema.parse(
      await http<unknown>(
        `/gacha/pools/${encodeURIComponent(poolId)}/progress`,
        { auth: true },
      ),
    );
  },

  async getMembership(): Promise<MembershipView> {
    return MembershipViewSchema.parse(
      await http<unknown>("/me/membership", { auth: true }),
    );
  },

  async getBond(): Promise<BondView> {
    return BondViewSchema.parse(await http<unknown>("/me/bond", { auth: true }));
  },

  async inviteBond(type: RelationshipType): Promise<BondView> {
    return BondViewSchema.parse(
      await http<unknown>("/me/bond/invite", {
        method: "POST",
        body: { type },
        auth: true,
      }),
    );
  },

  async acceptBond(code: string): Promise<BondView> {
    return BondViewSchema.parse(
      await http<unknown>("/me/bond/accept", {
        method: "POST",
        body: { code },
        auth: true,
      }),
    );
  },

  async releaseBond(): Promise<BondView> {
    return BondViewSchema.parse(
      await http<unknown>("/me/bond/release", { method: "POST", auth: true }),
    );
  },

  async getDrawHistory(
    options: { limit?: number; cursor?: string } = {},
  ): Promise<ReturnType<typeof DrawHistoryPageSchema.parse>> {
    const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 20)));
    const query = [`limit=${limit}`];
    if (options.cursor) query.push(`cursor=${encodeURIComponent(options.cursor)}`);
    return DrawHistoryPageSchema.parse(
      await http<unknown>(`/gacha/draws?${query.join("&")}`, { auth: true }),
    );
  },

  async grantDevDiamonds(diamonds: number, title: string): Promise<Wallet> {
    return sharedSchema.Wallet.parse(
      await http<unknown>("/me/wallet/dev-grant", {
        method: "POST",
        body: { diamonds, title },
        auth: true,
      }),
    );
  },

  async getCommerceStatus(): Promise<CommerceStatus> {
    return CommerceStatusSchema.parse(
      await http<unknown>("/commerce/status", { auth: true }),
    );
  },

  async getCommerceCatalog() {
    return CommerceSkuSchema.array().parse(
      await http<unknown>("/commerce/catalog"),
    );
  },

  async createOrder(skuId: string, channel: PaymentChannel): Promise<OrderView> {
    return OrderViewSchema.parse(
      await http<unknown>("/commerce/orders", {
        method: "POST",
        body: { skuId, channel },
        auth: true,
      }),
    );
  },

  async recoverApplePurchase(
    appAccountToken: string,
    transactionId: string,
  ): Promise<OrderView> {
    return OrderViewSchema.parse(
      await http<unknown>("/commerce/orders/apple/recover", {
        method: "POST",
        body: RecoverAppleInput.parse({ appAccountToken, transactionId }),
        auth: true,
      }),
    );
  },

  async prepareAlipayPurchase(skuId: string, requestId: string): Promise<AlipayPrepared> {
    return AlipayPrepared.parse(await http<unknown>("/commerce/orders/alipay", {
      method: "POST", body: AlipayOrderInput.parse({ skuId, requestId }), auth: true,
    }));
  },

  async reconcileAlipayPurchase(orderId: string): Promise<OrderView> {
    return OrderViewSchema.parse(await http<unknown>("/commerce/orders/alipay/reconcile", {
      method: "POST", body: { orderId }, auth: true,
    }));
  },

  async cancelAlipayPurchase(orderId: string): Promise<OrderView> {
    return OrderViewSchema.parse(await http<unknown>("/commerce/orders/alipay/cancel", {
      method: "POST", body: { orderId }, auth: true,
    }));
  },

  async getPendingAlipayPurchases(cursor?: string): Promise<AlipayPending> {
    return AlipayPending.parse(await http<unknown>(`/commerce/orders/alipay/pending${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { auth: true }));
  },

  async downloadEntitlement(entitlementId: string): Promise<{
    entitlementId: string;
    url: string;
    expiresAt: string;
  }> {
    return EntitlementDownloadSchema.parse(
      await http<unknown>(
        `/me/entitlements/${encodeURIComponent(entitlementId)}/download`,
        { auth: true },
      ),
    );
  },

  // --- 鉴权（mock；接后端时换成对应 OpenAPI 操作）-------------------------
  async sendOtp(
    phone: string,
    scene: "login" | "register" | "reset" | "bind",
  ): Promise<{ sent: true; devCode?: string }> {
    assertPhone(phone);
    if (USE_REAL_API) {
      return http<{ sent: true; devCode?: string }>("/auth/otp/send", {
        method: "POST",
        body: { phone, scene },
      });
    }
    await delay(400);
    return { sent: true, devCode: "123456" };
  },
  async loginByPassword(phone: string, password: string): Promise<User> {
    assertPhone(phone);
    assertPassword(password);
    if (USE_REAL_API) {
      const r = await authClient.authenticate<AuthSession>("/auth/login", { phone, password });
      return fromApiUser(r.user);
    }
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async loginByOtp(phone: string, code: string): Promise<User> {
    assertPhone(phone);
    assertCode(code);
    if (USE_REAL_API) {
      const r = await authClient.authenticate<AuthSession>("/auth/otp/login", { phone, code });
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
      const r = await authClient.authenticate<AuthSession>("/auth/register", { phone, code, password });
      return fromApiUser(r.user);
    }
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async resetPassword(phone: string, code: string, password: string): Promise<{ ok: true }> {
    assertPhone(phone);
    assertCode(code);
    assertPassword(password);
    if (USE_REAL_API) {
      return http<{ ok: true }>("/auth/password/reset", {
        method: "POST",
        body: { phone, code, password },
      });
    }
    await delay();
    return { ok: true };
  },
  async loginByProvider(
    provider: "wechat" | "qq" | "apple",
  ): Promise<{ user: User; needsBind: boolean }> {
    if (USE_REAL_API) throw new Error("第三方登录尚未开通，请使用手机号登录");
    await delay(600);
    // mock：微信首登要求补绑手机号；QQ/Apple 直接进
    const needsBind = provider === "wechat";
    const providers: AuthProvider[] = [provider];
    return { user: makeUser({ nickname: providerNickname[provider], authProviders: providers }), needsBind };
  },
  async bindPhone(phone: string, code: string): Promise<User> {
    if (USE_REAL_API) throw new Error("第三方账号绑定尚未开通，请使用手机号登录");
    assertPhone(phone);
    assertCode(code);
    await delay();
    return makeUser({ authProviders: ["wechat", "phone_otp"] });
  },

  // --- 账号管理（正式 API / 本地预览）------------------------------------
  async changePassword(oldPassword: string, newPassword: string): Promise<{ ok: true }> {
    if (!oldPassword) throw new Error("请输入原密码");
    assertPassword(newPassword);
    if (USE_REAL_API) {
      return http<{ ok: true }>("/auth/password/change", {
        method: "POST",
        body: { oldPassword, newPassword },
        auth: true,
      });
    }
    await delay();
    return { ok: true };
  },
  async changePhone(newPhone: string, code: string): Promise<User> {
    assertPhone(newPhone);
    assertCode(code);
    if (USE_REAL_API) {
      const user = await http<AuthUser>("/auth/phone/change", {
        method: "POST",
        body: { phone: newPhone, code },
        auth: true,
      });
      return fromApiUser(user);
    }
    await delay();
    return makeUser({ authProviders: ["phone_otp"] });
  },
  async bindProvider(_provider: "wechat" | "qq" | "apple"): Promise<{ ok: true }> {
    if (USE_REAL_API) throw new Error("第三方账号绑定尚未开通");
    await delay(500);
    return { ok: true };
  },
  async unbindProvider(_provider: "wechat" | "qq" | "apple"): Promise<{ ok: true }> {
    if (USE_REAL_API) throw new Error("第三方账号解绑尚未开通");
    await delay();
    return { ok: true };
  },
  async deleteAccount(): Promise<{ ok: true }> {
    if (USE_REAL_API) {
      await http("/auth/account", { method: "DELETE", auth: true });
      return { ok: true };
    }
    await delay();
    return { ok: true };
  },
  /** 登出:清本地 token(真实模式顺带通知后端,失败忽略)。 */
  async logout(): Promise<void> {
    if (USE_REAL_API) await authClient.logout();
  },
};

export type Api = typeof api;
