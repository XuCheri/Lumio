import { describe, expect, it } from "vitest";

import {
  BondAcceptInput,
  BondView,
  DrawHistoryPage,
  MembershipView,
  membershipQuota,
} from "./account-contract";

describe("account contracts", () => {
  it("accepts a zeroed membership and rejects a negative quota", () => {
    const view = {
      tier: "none",
      expiresAt: null,
      dailyUsed: 0,
      dailyDate: "2026-08-27",
      dailyFreeTotal: 0,
      dailyFreeLeft: 0,
      isMember: false,
    };
    expect(MembershipView.safeParse(view).success).toBe(true);
    expect(MembershipView.safeParse({ ...view, dailyFreeLeft: -1 }).success).toBe(false);
    expect(membershipQuota("annual", true)).toEqual({ dailyFreeTotal: 3 });
    expect(membershipQuota("annual", false)).toEqual({ dailyFreeTotal: 0 });
  });

  it("requires a code of at least 6 characters to accept a bond", () => {
    expect(BondAcceptInput.safeParse({ code: "LUMIO-AB" }).success).toBe(true);
    expect(BondAcceptInput.safeParse({ code: "AB12" }).success).toBe(false);
    expect(
      BondView.safeParse({
        status: "none",
        type: null,
        code: null,
        partner: null,
        anniversary: null,
      }).success,
    ).toBe(true);
  });

  it("keeps draw history cursor nullable", () => {
    expect(DrawHistoryPage.safeParse({ items: [], nextCursor: null }).success).toBe(true);
    expect(DrawHistoryPage.safeParse({ items: [], nextCursor: "" }).success).toBe(false);
  });
});
