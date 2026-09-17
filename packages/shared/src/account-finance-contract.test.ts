import { describe, expect, it } from "vitest";
import {
  AccountFinanceQuery,
  OwnOrderDetail,
  OwnOrderQuery,
  OwnOrderSummary,
} from "./account-finance-contract";
import { LedgerEntryView } from "./stage3-contract";

describe("account finance read contracts", () => {
  it("bounds pagination and rejects caller identity, invalid status or cursor", () => {
    expect(AccountFinanceQuery.parse({})).toEqual({ limit: 20 });
    expect(OwnOrderQuery.parse({ limit: "100", status: "paid" }).limit).toBe(
      100,
    );
    for (const input of [
      { limit: 0 },
      { limit: 101 },
      { limit: 1.5 },
      { limit: "no" },
      { cursor: "" },
      { cursor: "x".repeat(201) },
      { userId: "other" },
    ])
      expect(AccountFinanceQuery.safeParse(input).success).toBe(false);
    expect(OwnOrderQuery.safeParse({ status: "delivered" }).success).toBe(
      false,
    );
  });
  it("preserves unknown historical SKU/kind/channel and snapshot amount", () => {
    const order = OwnOrderSummary.parse({
      id: "old-order",
      kind: "legacy_kind",
      skuId: "retired",
      amountCny: 37,
      status: "pending",
      channel: "legacy_channel",
      createdAt: "2026-01-01T00:00:00.000Z",
      paidAt: null,
    });
    expect(
      OwnOrderDetail.parse({ order, ledger: { items: [], nextCursor: null } })
        .order,
    ).toEqual(order);
    expect(order.status).toBe("pending");
    expect(
      OwnOrderSummary.parse({ ...order, channel: null }).channel,
    ).toBeNull();
  });
  it("missing old-server ledger fields remain unknown rather than fake zero", () => {
    const old = {
      id: "entry",
      kind: "buyer_top_up",
      title: "历史入账",
      diamonds: 3,
      tickets: 0,
      createdAt: "2026-01-01T00:00:00Z",
    };
    expect(LedgerEntryView.parse(old)).toMatchObject({
      balanceDiamonds: null,
      balanceTickets: null,
      orderId: null,
    });
    expect(
      LedgerEntryView.parse({
        ...old,
        balanceDiamonds: 103,
        balanceTickets: 2,
        orderId: "order",
      }),
    ).toMatchObject({
      balanceDiamonds: 103,
      balanceTickets: 2,
      orderId: "order",
    });
  });
});
