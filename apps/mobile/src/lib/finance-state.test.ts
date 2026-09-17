import { describe, expect, it, vi } from "vitest";
import { QueryClient, InfiniteQueryObserver } from "@tanstack/react-query";
import {
  collectedFinanceItems,
  financeDate,
  financeRead,
  historicalAmount,
  orderChannelLabel,
  orderKindLabel,
  orderStatusLabel,
} from "./finance-state";
import { resetFinancePages } from "./finance-query";

describe("finance dates in Beijing time", () => {
  it.each([
    ["2026-09-18T16:01:02.000Z", "2026-09-19 00:01:02（北京时间）"],
    ["2026-01-31T23:59:59.000Z", "2026-02-01 07:59:59（北京时间）"],
    ["2026-12-31T16:00:00.000Z", "2027-01-01 00:00:00（北京时间）"],
  ])("formats day, month and year boundaries for %s", (value, expected) => {
    expect(financeDate(value)).toBe(expected);
  });
  it("shows the same time for equivalent timestamps with different offsets", () => {
    const expected = "2026-01-01 08:00:00（北京时间）";
    for (const value of [
      "2026-01-01T00:00:00.000Z",
      "2026-01-01T08:00:00+08:00",
      "2025-12-31T19:00:00-05:00",
    ])
      expect(financeDate(value)).toBe(expected);
  });
  it("preserves invalid input instead of inventing a date", () => {
    expect(financeDate("invalid-date")).toBe("invalid-date");
    expect(financeDate("")).toBe("");
  });
  it("does not require locale formatting support from the runtime", () => {
    const locale = vi
      .spyOn(Date.prototype, "toLocaleString")
      .mockImplementation(() => {
        throw new Error("locale data unavailable");
      });
    try {
      expect(financeDate("2026-01-01T00:00:00.000Z")).toBe(
        "2026-01-01 08:00:00（北京时间）",
      );
      expect(locale).not.toHaveBeenCalled();
    } finally {
      locale.mockRestore();
    }
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
describe("account finance reads", () => {
  it.each([
    { userId: "b", epoch: 2 },
    { userId: "a", epoch: 3 },
    { userId: null, epoch: 2 },
  ])("rejects late results after scope changes to %j", async (next) => {
    let current: { userId: string | null; epoch: number } = {
      userId: "a",
      epoch: 2,
    };
    const response = deferred<string>();
    const result = financeRead(
      { ...current },
      () => current,
      () => response.promise,
    );
    const rejected = expect(result).rejects.toThrow("登录状态已变化");
    current = next;
    response.resolve("private A records");
    await rejected;
  });
  it("does not start a request bound to an obsolete session", async () => {
    const read = vi.fn();
    await expect(
      financeRead(
        { userId: "a", epoch: 1 },
        () => ({ userId: "a", epoch: 2 }),
        read,
      ),
    ).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });
  it("preserves historical amount and unknown identifiers; missing payment never becomes a guessed channel", () => {
    expect(historicalAmount(37)).toBe("¥37.00");
    expect(orderKindLabel("retired_kind")).toBe("retired_kind");
    expect(orderChannelLabel("legacy_channel")).toBe("legacy_channel");
    expect(orderChannelLabel(null)).toBe("支付渠道未记录");
    expect(orderStatusLabel.paid).not.toBe(orderStatusLabel.fulfilled);
  });
  it("keeps loaded pages on next-page failure and reloads only the first cursor on refresh", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const key = ["account", "ledger", "author", "pages", 3];
    const query = vi.fn(
      async ({ pageParam }: { pageParam: string | undefined }) => {
        if (pageParam === "next" && fail) throw new Error("network");
        return pageParam
          ? { items: [{ id: "second" }], nextCursor: null }
          : { items: [{ id: "first" }], nextCursor: "next" };
      },
    );
    let fail = true;
    const observer = new InfiniteQueryObserver(client, {
      queryKey: key,
      queryFn: query,
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await observer.refetch();
      await observer.fetchNextPage();
      expect(observer.getCurrentResult().isFetchNextPageError).toBe(true);
      expect(
        collectedFinanceItems(observer.getCurrentResult().data?.pages),
      ).toEqual([{ id: "first" }]);
      fail = false;
      await observer.fetchNextPage();
      expect(
        collectedFinanceItems(observer.getCurrentResult().data?.pages),
      ).toEqual([{ id: "first" }, { id: "second" }]);
      query.mockClear();
      await resetFinancePages(client, key);
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0]?.[0].pageParam).toBeUndefined();
      expect(observer.getCurrentResult().data?.pages).toHaveLength(1);
    } finally {
      unsubscribe();
      client.clear();
    }
  });
  it("cannot let an old pending page overwrite the refreshed first page", async () => {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
      }),
      next = deferred<{ items: { id: string }[]; nextCursor: null }>();
    const key = ["account", "orders", "author", "list", 1];
    let fresh = false;
    const observer = new InfiniteQueryObserver(client, {
      queryKey: key,
      initialPageParam: undefined as string | undefined,
      queryFn: async ({ pageParam, signal }) => {
        void signal.aborted;
        return pageParam
          ? next.promise
          : { items: [{ id: fresh ? "fresh" : "old" }], nextCursor: "next" };
      },
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await observer.refetch();
      const old = observer.fetchNextPage();
      fresh = true;
      await resetFinancePages(client, key);
      next.resolve({ items: [{ id: "late" }], nextCursor: null });
      await old;
      expect(
        collectedFinanceItems(observer.getCurrentResult().data?.pages),
      ).toEqual([{ id: "fresh" }]);
    } finally {
      unsubscribe();
      client.clear();
    }
  });
});
