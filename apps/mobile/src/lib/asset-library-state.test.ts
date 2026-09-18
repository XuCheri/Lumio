import { afterEach, describe, expect, it, vi } from "vitest";
import type { DrawResponse } from "@lumio/shared";
import { applyDrawResult } from "./account-query";
import { queryClient } from "./query";
import {
  assetPreviewUrl,
  drawChargeLabel,
  entitlementKindLabel,
  libraryQueryKeys,
  licenseLabel,
  permissionStateLabel,
  recordedEntitlementStatus,
  currentPermissionState,
  watchPermissionExpiry,
} from "./asset-library-state";

describe("asset library display and invalidation", () => {
  afterEach(() => {
    queryClient.clear();
    vi.useRealTimers();
  });
  it("expires a saved valid state at its exact boundary without promoting inconsistent rights", () => {
    const deadline = "2026-09-18T04:00:00.000Z",
      timestamp = Date.parse(deadline);
    expect(currentPermissionState("valid", deadline, timestamp - 1)).toBe(
      "valid",
    );
    expect(currentPermissionState("valid", deadline, timestamp)).toBe(
      "expired",
    );
    expect(currentPermissionState("exhausted", deadline, timestamp + 1)).toBe(
      "expired",
    );
    expect(currentPermissionState("invalid", deadline, timestamp + 1)).toBe(
      "invalid",
    );
    expect(currentPermissionState("expired", deadline, timestamp - 1)).toBe(
      "expired",
    );
    expect(currentPermissionState("valid", null, timestamp)).toBe("valid");
  });
  it("updates at expiry and cancels on disposal without overflowing long deadlines", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-18T04:00:00.000Z"));
    const update = vi.fn();
    const stop = watchPermissionExpiry(
      new Date(Date.now() + 1000).toISOString(),
      update,
    );
    vi.advanceTimersByTime(999);
    expect(update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(update).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    stop();
    const dispose = watchPermissionExpiry(
      new Date(Date.now() + 60_000).toISOString(),
      update,
    );
    dispose();
    vi.advanceTimersByTime(60_001);
    expect(update).toHaveBeenCalledTimes(1);
    const stopLong = watchPermissionExpiry(
      new Date(Date.now() + 4_000_000_000).toISOString(),
      update,
    );
    vi.advanceTimersByTime(2);
    expect(update).toHaveBeenCalledTimes(1);
    stopLong();
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each([
    [0, 1, "消耗 1 扭蛋券"],
    [12, 0, "消耗 12 钻石"],
    [12, 2, "消耗 12 钻石 · 2 扭蛋券"],
    [0, 0, "本次未消耗钻石或扭蛋券"],
  ])(
    "describes the stored cost %s/%s without inventing a member benefit",
    (diamonds, tickets, expected) => {
      expect(drawChargeLabel(diamonds, tickets)).toBe(expected);
    },
  );
  it("preserves unrecognized licenses and recorded statuses instead of upgrading rights", () => {
    expect(licenseLabel("custom_license_2024")).toBe("custom_license_2024");
    expect(entitlementKindLabel("legacy_right")).toBe("legacy_right");
    expect(recordedEntitlementStatus("revoked")).toBe("revoked");
    expect(permissionStateLabel.expired).toBe("授权已到期");
    expect(permissionStateLabel.exhausted).toBe("可用次数已用完");
  });
  it("resolves a historical API preview on native while preserving missing and absolute references", () => {
    expect(
      assetPreviewUrl(
        "/api/catalog/items/old-item/preview",
        "https://api.example.cn/api",
      ),
    ).toBe("https://api.example.cn/api/catalog/items/old-item/preview");
    expect(assetPreviewUrl("/api/catalog/items/old-item/preview", "/api")).toBe(
      "/api/catalog/items/old-item/preview",
    );
    expect(
      assetPreviewUrl(
        "https://media.example.cn/p.webp",
        "https://api.example.cn/api",
      ),
    ).toBe("https://media.example.cn/p.webp");
    expect(assetPreviewUrl(null, "https://api.example.cn/api")).toBeNull();
  });
  it("invalidates every library list, detail, stats and login generation after a draw without touching another account", () => {
    const mine = [
      [...libraryQueryKeys.root("a"), 1, "assets", 1, {}],
      [...libraryQueryKeys.root("a"), 1, "assets", 20, { theme: "old" }],
      [...libraryQueryKeys.root("a"), 1, "asset", "old-asset"],
      [...libraryQueryKeys.root("a"), 2, "entitlements", 20],
      [...libraryQueryKeys.root("a"), 2, "entitlement", "old-right"],
      [...libraryQueryKeys.root("a"), 2, "draws"],
      [...libraryQueryKeys.root("a"), 2, "draw", "old-draw"],
    ];
    const other = [...libraryQueryKeys.root("b"), 1, "assets", 20, {}];
    for (const key of [...mine, other])
      queryClient.setQueryData(key, { saved: true });
    applyDrawResult("a", "pool", {
      wallet: { userId: "a", diamonds: 12, gachaTickets: 0, balanceCny: 0 },
      progress: {
        poolId: "pool",
        poolVersionId: "version",
        collectedCount: 1,
        pity: 1,
      },
      remainingStock: {},
    } as DrawResponse);
    for (const key of mine)
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(other)).toEqual({ saved: true });
  });
});
