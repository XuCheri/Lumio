import { describe, expect, it } from "vitest";
import {
  CreatePoolDraftInput,
  type PoolDraftConfig,
} from "./pool-draft-contract";
const config: PoolDraftConfig = {
  merchantId: null,
  tier: "standard",
  currency: "diamond",
  unitPriceAmount: null,
  pityEvery: null,
  startsAt: null,
  endsAt: null,
  themes: [],
  items: [],
  adminNotes: "",
};
const draft = {
  id: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
  title: "筹备",
  config,
};
describe("奖池筹备契约", () => {
  it("允许保存未填价格、商家和作品的草稿，但拒绝空名称", () => {
    expect(CreatePoolDraftInput.parse(draft).config.unitPriceAmount).toBeNull();
    expect(
      CreatePoolDraftInput.safeParse({ ...draft, title: " " }).success,
    ).toBe(false);
  });
  it("嵌套内容严格校验，拒绝状态、文件路径和发布权限注入", () => {
    for (const input of [
      { ...draft, status: "live" },
      { ...draft, config: { ...config, coverUrl: "private/master.png" } },
      {
        ...draft,
        config: {
          ...config,
          items: [
            {
              productId: "p",
              rarity: "normal",
              stock: 1,
              weightBps: 10000,
              storageKey: "private/master",
            },
          ],
        },
      },
    ])
      expect(CreatePoolDraftInput.safeParse(input).success).toBe(false);
  });
  it("权重和库存必须为有界整数，拒绝重复作品", () => {
    const item = {
      productId: "p",
      rarity: "normal",
      stock: 1,
      weightBps: 10000,
    };
    for (const change of [
      { stock: 0 },
      { stock: 1.5 },
      { stock: 1000001 },
      { weightBps: 0 },
      { weightBps: 10001 },
      { weightBps: 50.5 },
    ])
      expect(
        CreatePoolDraftInput.safeParse({
          ...draft,
          config: { ...config, items: [{ ...item, ...change }] },
        }).success,
      ).toBe(false);
    expect(
      CreatePoolDraftInput.safeParse({
        ...draft,
        config: { ...config, items: [item, item] },
      }).success,
    ).toBe(false);
  });
  it("日期标准化后比较顺序，不受客户端时区表示影响", () => {
    const dates = {
      ...config,
      startsAt: "2026-09-10T10:00:00+08:00",
      endsAt: "2026-09-10T03:00:00Z",
    };
    expect(
      CreatePoolDraftInput.parse({ ...draft, config: dates }).config.startsAt,
    ).toBe("2026-09-10T02:00:00.000Z");
    expect(
      CreatePoolDraftInput.safeParse({
        ...draft,
        config: { ...dates, endsAt: "2026-09-10T01:00:00Z" },
      }).success,
    ).toBe(false);
  });
  it("标签去空白后不能重复或超过长度", () => {
    expect(
      CreatePoolDraftInput.parse({
        ...draft,
        config: { ...config, themes: [" 古风 "] },
      }).config.themes,
    ).toEqual(["古风"]);
    for (const themes of [["古风", " 古风 "], ["a".repeat(21)], [" "]])
      expect(
        CreatePoolDraftInput.safeParse({
          ...draft,
          config: { ...config, themes },
        }).success,
      ).toBe(false);
  });
});
