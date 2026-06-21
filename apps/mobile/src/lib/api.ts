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
} from "@lumio/shared";

/**
 * Mock API 服务 —— Phase 0 的「后端接缝」。
 * 现在返回本地 mock；接真实后端时，仅把这些函数换成对 services/api 的 HTTP 调用，
 * 上层 UI / TanStack Query 不变。函数签名即未来 OpenAPI 操作。
 */

const delay = (ms = 280) => new Promise((r) => setTimeout(r, ms));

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
};

export type Api = typeof api;
