import { describe, expect, it } from "vitest";
import {
  PoolCollectionPage,
  PoolCollectionQuery,
  PoolCollectionState,
  RecordPoolView,
  SetPoolFavorite,
} from "./pool-collection-contract";

describe("account pool collections", () => {
  it("requires an explicit desired favorite state and derives ownership on the server", () => {
    for (const favorite of [true, false])
      expect(SetPoolFavorite.parse({ favorite })).toEqual({ favorite });
    for (const value of [
      {},
      { favorite: "false" },
      { favorite: 1 },
      { favorite: true, userId: "another-account" },
      { favorite: false, recordedAt: "2099-01-01T00:00:00.000Z" },
    ])
      expect(SetPoolFavorite.safeParse(value).success).toBe(false);
    expect(RecordPoolView.parse({})).toEqual({});
    expect(RecordPoolView.safeParse({ userId: "other" }).success).toBe(false);
    expect(RecordPoolView.safeParse({ viewedAt: "future" }).success).toBe(
      false,
    );
  });
  it("bounds pages and never accepts an ownership selector", () => {
    expect(PoolCollectionQuery.parse({ kind: "favorites" })).toEqual({
      kind: "favorites",
      page: 1,
      pageSize: 20,
    });
    for (const input of [
      { kind: "drafts" },
      { kind: "history", page: 0 },
      { kind: "favorites", pageSize: 51 },
      { kind: "history", page: 1.2 },
      { kind: "history", userId: "other" },
    ])
      expect(PoolCollectionQuery.safeParse(input).success).toBe(false);
  });
  it("retains unavailable pool references without inventing public content", () => {
    expect(
      PoolCollectionPage.parse({
        items: [
          { poolId: "withdrawn-pool", recordedAt: "2026-09-18T00:00:00.000Z" },
        ],
        page: 1,
        pageSize: 20,
        total: 1,
      }).items[0]?.poolId,
    ).toBe("withdrawn-pool");
    expect(
      PoolCollectionState.parse({
        poolId: "pool",
        favorite: false,
        viewedAt: null,
      }).favorite,
    ).toBe(false);
    expect(
      PoolCollectionState.safeParse({
        poolId: "pool",
        favorite: false,
        viewedAt: "yesterday",
      }).success,
    ).toBe(false);
  });
});
