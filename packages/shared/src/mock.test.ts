import { describe, it, expect } from "vitest";
import * as S from "./schema";
import {
  mockHomeFeed,
  mockDailyFreePool,
  mockPools,
  mockPosts,
  mockEntitlements,
  mockWallet,
  mockRelationship,
  mockWatermarkTemplates,
} from "./mock";

describe("mock fixtures conform to domain schema", () => {
  it("home feed parses", () => {
    expect(() => S.HomeFeed.parse(mockHomeFeed)).not.toThrow();
  });

  it("every pool parses and stock is consistent", () => {
    for (const pool of mockPools) {
      expect(() => S.GachaPool.parse(pool)).not.toThrow();
      for (const item of pool.currentVersion.items) {
        expect(item.remainingStock).toBeLessThanOrEqual(item.totalStock);
      }
    }
  });

  it("every published pool version has positive probabilities summing to 1", () => {
    for (const pool of [mockDailyFreePool, ...mockPools]) {
      const total = pool.currentVersion.items.reduce((s, i) => s + i.rate, 0);
      pool.currentVersion.items.forEach((item) => expect(item.rate).toBeGreaterThan(0));
      expect(total).toBeCloseTo(1, 12);
      expect(pool.currentVersion.items.find((item) => item.rarity === "hidden")?.rate).toBe(0.012);
    }
  });

  it("posts / entitlements / wallet / relationship / watermark templates parse", () => {
    mockPosts.forEach((p) => expect(() => S.Post.parse(p)).not.toThrow());
    mockEntitlements.forEach((e) => expect(() => S.Entitlement.parse(e)).not.toThrow());
    expect(() => S.Wallet.parse(mockWallet)).not.toThrow();
    expect(() => S.Relationship.parse(mockRelationship)).not.toThrow();
    mockWatermarkTemplates.forEach((w) => expect(() => S.WatermarkTemplate.parse(w)).not.toThrow());
  });

  it("every entitlement carries a forensic trace id", () => {
    mockEntitlements.forEach((e) => expect(e.traceId).toMatch(/^TRC-/));
  });
});
