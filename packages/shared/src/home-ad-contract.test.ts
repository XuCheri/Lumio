import { describe, expect, it } from "vitest";
import {
  CreateHomeAdInput,
  UpdateHomeAdInput,
  HomeAdFields,
  homeAdHref,
  PublicAdImageUrl,
  PublicHomeAds,
} from "./home-ad-contract";
const fields = {
  title: " 广告 ",
  subtitle: " 说明 ",
  imageUrl: "https://images.example.com/banner.jpg",
  placement: "hero",
  sortOrder: 0,
  targetKind: "none",
  targetId: null,
  startsAt: null,
  endsAt: null,
};
describe("首页广告边界", () => {
  it("创建只允许草稿字段，拒绝额外状态及服务器字段", () => {
    const input = { ...fields, id: "10000000-0000-4000-8000-000000000001" };
    expect(CreateHomeAdInput.parse(input).title).toBe("广告");
    for (const extra of [
      { status: "live" },
      { revision: 2 },
      { href: "https://evil.example.com" },
    ])
      expect(CreateHomeAdInput.safeParse({ ...input, ...extra }).success).toBe(
        false,
      );
  });
  it("图片不能使用执行协议、明文、凭证、本地地址或私有文件 URL", () => {
    for (const image of [
      "javascript:alert(1)",
      "data:image/png;base64,eA==",
      "http://example.com/a.png",
      "https://user:password@example.com/a.png",
      "https://127.0.0.1/a.png",
      "https://localhost/a.png",
      "https://a.internal/a.png",
      "/api/admin/artworks/x/media",
      "https://example.com:8443/a.png",
    ])
      expect(PublicAdImageUrl.safeParse(image).success, image).toBe(false);
  });
  it("时间归一化为 UTC，拒绝倒序时间与非整数排序", () => {
    expect(
      HomeAdFields.parse({ ...fields, startsAt: "2026-10-01T08:00:00+08:00" })
        .startsAt,
    ).toBe("2026-10-01T00:00:00.000Z");
    expect(
      HomeAdFields.safeParse({
        ...fields,
        startsAt: "2026-10-01T00:00:00Z",
        endsAt: "2026-09-30T00:00:00Z",
      }).success,
    ).toBe(false);
    expect(HomeAdFields.safeParse({ ...fields, sortOrder: 0.5 }).success).toBe(
      false,
    );
  });
  it("跳转内容必须匹配类型，不能拼接外链或任意路由", () => {
    expect(
      HomeAdFields.safeParse({ ...fields, targetKind: "pool" }).success,
    ).toBe(false);
    expect(
      HomeAdFields.safeParse({ ...fields, targetId: "some-id" }).success,
    ).toBe(false);
    expect(
      HomeAdFields.safeParse({
        ...fields,
        targetKind: "pool",
        targetId: "../settings",
      }).success,
    ).toBe(false);
    expect(homeAdHref({ targetKind: "merchant", targetId: "merchant-1" })).toBe(
      "/shop/merchant-1",
    );
    expect(homeAdHref({ targetKind: "pool", targetId: "../login" })).toBeNull();
    expect(homeAdHref({ targetKind: "none", targetId: null })).toBeNull();
  });
  it("更新要求修订号，公共响应只保留展示字段", () => {
    expect(
      UpdateHomeAdInput.safeParse({ ...fields, status: "live" }).success,
    ).toBe(false);
    const result = PublicHomeAds.parse({
      items: [
        {
          ...fields,
          id: "ad-1",
          revision: 7,
          status: "live",
          createdAt: "secret",
        },
      ],
      serverTime: "2026-09-09T00:00:00Z",
    });
    expect(result.items[0]).not.toHaveProperty("revision");
    expect(result.items[0]).not.toHaveProperty("status");
  });
});
