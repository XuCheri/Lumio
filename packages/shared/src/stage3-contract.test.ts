import { describe, expect, it } from "vitest";

import { drawModeLabel, drawModeQuantity } from "./labels";
import { mockHomeFeed, mockPools, mockWallet } from "./mock";
import { DrawMode } from "./schema";
import {
  CatalogHome,
  DrawRequest,
  DrawResponse,
  LedgerPage,
  LedgerEntryView,
  OwnedAsset,
  PoolProgressView,
} from "./stage3-contract";

describe("stage 3 API contracts", () => {
  const pool = mockPools[0]!;
  const item = pool.currentVersion.items[0]!;

  it("keeps catalog/home compatible with the existing home feed", () => {
    expect(CatalogHome.safeParse(mockHomeFeed).success).toBe(true);
  });

  it("publishes the mobile draw modes and dynamic box quantity", () => {
    expect(DrawMode.options).toEqual(["single", "five", "box"]);
    expect(drawModeLabel).toEqual({ single: "单抽", five: "五连", box: "抱盒" });
    expect(drawModeQuantity).toEqual({ single: 1, five: 5, box: 0 });
  });

  it("validates ledger, owned asset and pool progress views", () => {
    expect(
      LedgerEntryView.safeParse({
        id: "ledger-1",
        kind: "gacha_draw_debit",
        title: "潮光之盒 · 单抽",
        diamonds: -12,
        tickets: 0,
        createdAt: "2026-08-18T10:00:00.000Z",
      }).success,
    ).toBe(true);
    expect(
      LedgerPage.safeParse({
        items: [
          {
            id: "ledger-1",
            kind: "gacha_draw_debit",
            title: "潮光之盒 · 单抽",
            diamonds: -12,
            tickets: 0,
            createdAt: "2026-08-18T10:00:00.000Z",
          },
        ],
        nextCursor: "ledger-1",
      }).success,
    ).toBe(true);
    expect(
      OwnedAsset.safeParse({
        id: "owned-1",
        itemId: item.id,
        item,
        count: 1,
        acquiredAt: "2026-08-18T10:00:00.000Z",
      }).success,
    ).toBe(true);
    const progress = {
      poolId: pool.id,
      poolVersionId: pool.currentVersion.id,
      collectedCount: 1,
      pity: 3,
    };
    expect(PoolProgressView.safeParse(progress).success).toBe(true);
    expect(PoolProgressView.safeParse({ ...progress, poolVersionId: "" }).success).toBe(false);
    expect(PoolProgressView.safeParse({ ...progress, pity: -1 }).success).toBe(false);
  });

  it("enforces draw request ids, modes and idempotency key boundaries", () => {
    const request = {
      poolId: pool.id,
      poolVersionId: pool.currentVersion.id,
      mode: "single" as const,
      idempotencyKey: "12345678",
    };
    expect(DrawRequest.safeParse(request).success).toBe(true);
    expect(DrawRequest.safeParse({ ...request, mode: "triple" }).success).toBe(false);
    expect(DrawRequest.safeParse({ ...request, idempotencyKey: "1234567" }).success).toBe(false);
    expect(DrawRequest.safeParse({ ...request, idempotencyKey: "invalid/key" }).success).toBe(false);
    expect(DrawRequest.safeParse({ ...request, idempotencyKey: "x".repeat(128) }).success).toBe(true);
    expect(DrawRequest.safeParse({ ...request, idempotencyKey: "x".repeat(129) }).success).toBe(false);
  });

  it("validates the atomic draw response including charges, positions and stock", () => {
    const response = {
      draw: {
        id: "draw-1",
        poolId: pool.id,
        poolVersionId: pool.currentVersion.id,
        userId: mockWallet.userId,
        mode: "single",
        quantity: 1,
        chargedDiamonds: 12,
        chargedTickets: 0,
        results: [
          {
            position: 0,
            itemId: item.id,
            name: item.name,
            rarity: item.rarity,
            thumbUrl: item.thumbUrl,
            duplicate: false,
          },
        ],
        probabilitySnapshotHash: "sha256:probability",
        seedDigest: "sha256:seed",
        createdAt: "2026-08-18T10:00:00.000Z",
      },
      wallet: mockWallet,
      progress: {
        poolId: pool.id,
        poolVersionId: pool.currentVersion.id,
        collectedCount: 1,
        pity: 1,
      },
      remainingStock: { [item.id]: item.remainingStock - 1 },
    };

    expect(DrawResponse.safeParse(response).success).toBe(true);
    expect(
      DrawResponse.safeParse({
        ...response,
        draw: { ...response.draw, chargedDiamonds: -1 },
      }).success,
    ).toBe(false);
    expect(
      DrawResponse.safeParse({
        ...response,
        draw: { ...response.draw, results: [{ ...response.draw.results[0], position: -1 }] },
      }).success,
    ).toBe(false);
  });
});
