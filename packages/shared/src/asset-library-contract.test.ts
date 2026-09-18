import { describe, expect, it } from "vitest";
import {
  AssetLibraryQuery,
  AssetLibraryPageQuery,
  AssetLibraryItem,
  EntitlementLibraryItem,
  DrawLibraryItem,
} from "./asset-library-contract";

const pool = {
  id: "pool",
  versionId: "version",
  version: 1,
  title: null,
  themes: [],
  merchant: null,
};
describe("account asset library contracts", () => {
  it("bounds paging and rejects user-supplied owner or unsupported query fields", () => {
    expect(AssetLibraryQuery.parse({})).toEqual({ limit: 20 });
    expect(
      AssetLibraryQuery.parse({ limit: "100", q: "  old title  " }),
    ).toEqual({ limit: 100, q: "old title" });
    for (const invalid of [
      { limit: 0 },
      { limit: 101 },
      { limit: 1.5 },
      { limit: "no" },
      { cursor: "" },
      { cursor: "x".repeat(201) },
      { userId: "other" },
      { rarity: "legendary" },
      { q: " " },
      { q: "x".repeat(81) },
      { theme: "x".repeat(41) },
      { merchantId: "x".repeat(129) },
    ])
      expect(AssetLibraryQuery.safeParse(invalid).success).toBe(false);
    expect(AssetLibraryPageQuery.safeParse({ rarity: "rare" }).success).toBe(
      false,
    );
  });
  it("represents incomplete immutable history without inventing current names or clean thumbnails", () => {
    const asset = AssetLibraryItem.parse({
      id: "owned",
      itemId: "item",
      productId: null,
      count: 2,
      latestAcquiredAt: "2026-09-18T00:00:00.000Z",
      item: { title: null, rarity: null, artists: [], previewUrl: null },
      pool,
      historyIncomplete: true,
    });
    expect(asset.item.title).toBeNull();
    expect(asset.pool.merchant).toBeNull();
    expect(asset.historyIncomplete).toBe(true);
  });
  it("separates saved entitlement status from permission and missing source", () => {
    const entitlement = {
      id: "right",
      productId: "product",
      title: "saved title",
      deliveryType: "image",
      license: "saved license",
      status: "verified",
      kind: "membership_included",
      remainingUses: null,
      expiresAt: null,
      acquiredAt: "2026-09-18T00:00:00.000Z",
      permissionState: "invalid",
      unavailableReason: "validity was not saved",
      traceId: "trace",
      artists: [],
      merchant: null,
      previewUrl: null,
      sourceState: "unrecorded",
      source: null,
    };
    expect(EntitlementLibraryItem.parse(entitlement).permissionState).toBe(
      "invalid",
    );
    expect(
      EntitlementLibraryItem.safeParse({
        ...entitlement,
        permissionState: "download_ready",
      }).success,
    ).toBe(false);
  });
  it("preserves separate actual draw currency amounts and exact nullable result links", () => {
    const draw = DrawLibraryItem.parse({
      id: "draw",
      pool,
      mode: "single",
      quantity: 1,
      chargedDiamonds: 0,
      chargedTickets: 1,
      walletAfterDiamonds: 200,
      walletAfterTickets: 0,
      createdAt: "2026-09-18T00:00:00.000Z",
      results: [
        {
          id: "result",
          position: 0,
          itemId: "item",
          duplicate: true,
          assetId: "owned",
          entitlementId: null,
          title: "saved",
          rarity: "rare",
          artists: [],
          previewUrl: null,
        },
      ],
    });
    expect(draw.chargedTickets).toBe(1);
    expect(draw.results[0]!.entitlementId).toBeNull();
  });
});
