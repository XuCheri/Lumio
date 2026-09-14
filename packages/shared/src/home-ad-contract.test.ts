import { describe, expect, it } from "vitest";
import {
  CreateHomeAdInput,
  UpdateHomeAdInput,
  HomeAdFields,
  homeAdHref,
  PublicAdImageUrl,
  PublicHomeAds,
  HOME_AD_IMAGE_MAX_BYTES,
  HOME_AD_IMAGE_MAX_PIXELS,
  HOME_AD_IMAGE_MAX_EDGE,
  HomeAdImageView,
  parseHomeAdImageUrl,
  homeAdImageUrl,
  homeAdImagePreviewUrl,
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

const adId = "abcdefab-1234-4234-8234-abcdefabcdef";
const imageId = "12345678-abcd-4def-8abc-0123456789ab";
const managedUrl = `/api/catalog/home-ads/${adId}/images/${imageId}`;
const previewUrl = `/api/admin/home-ads/${adId}/images/${imageId}`;
describe("首页广告托管图片契约", () => {
  it("只解析规范图片路径，后台预览转换不改变旧HTTPS地址", () => {
    expect(homeAdImageUrl(adId, imageId)).toBe(managedUrl);
    expect(parseHomeAdImageUrl(managedUrl)).toEqual({ adId, imageId });
    expect(PublicAdImageUrl.parse(managedUrl)).toBe(managedUrl);
    expect(homeAdImagePreviewUrl(managedUrl)).toBe(previewUrl);
    expect(parseHomeAdImageUrl(fields.imageUrl)).toBeNull();
    expect(homeAdImagePreviewUrl(fields.imageUrl)).toBe(fields.imageUrl);
    expect(PublicAdImageUrl.parse(fields.imageUrl)).toBe(fields.imageUrl);
    expect(HOME_AD_IMAGE_MAX_BYTES).toBe(8 * 1024 * 1024);
    expect(HOME_AD_IMAGE_MAX_PIXELS).toBe(24_000_000);
    expect(HOME_AD_IMAGE_MAX_EDGE).toBe(2048);
  });
  it("拒绝图片编号大写、编码、穿越、额外参数、其他API与非规范UUID路径", () => {
    const invalid = [
      managedUrl.toUpperCase(),
      managedUrl.replace(imageId, imageId.toUpperCase()),
      `${managedUrl}?token=secret`,
      `${managedUrl}#fragment`,
      `${managedUrl}/`,
      managedUrl.replace("/images/", "//images/"),
      managedUrl.replace("/images/", "/../images/"),
      managedUrl.replace("/images/", "%2fimages%2f"),
      managedUrl.replace(adId, "not-a-uuid"),
      managedUrl.replace(imageId, "00000000-0000-0000-0000-000000000000"),
      previewUrl,
      "/api/catalog/home-ads/",
      "/api/admin/artworks/private",
      `//evil.example.com${managedUrl}`,
      `http://example.com${managedUrl}`,
    ];
    for (const url of invalid) {
      expect(parseHomeAdImageUrl(url), url).toBeNull();
      expect(PublicAdImageUrl.safeParse(url).success, url).toBe(false);
      expect(homeAdImagePreviewUrl(url), url).toBeNull();
    }
    expect(parseHomeAdImageUrl(` ${managedUrl}`)).toBeNull();
    for (const id of ["../secret", "not-a-uuid"])
      expect(() => homeAdImageUrl(id, imageId)).toThrow();
    expect(() => homeAdImageUrl(adId, imageId.toUpperCase())).toThrow();
  });
  it("直接路径与UUID辅助函数拒绝尾随换行，字段仍保留输入trim", () => {
    for (const suffix of ["\n", "\r\n"]) {
      expect(parseHomeAdImageUrl(`${managedUrl}${suffix}`)).toBeNull();
      expect(homeAdImagePreviewUrl(`${managedUrl}${suffix}`)).toBeNull();
      expect(() => homeAdImageUrl(`${adId}${suffix}`, imageId)).toThrow();
      expect(() => homeAdImageUrl(adId, `${imageId}${suffix}`)).toThrow();
      expect(PublicAdImageUrl.parse(`${managedUrl}${suffix}`)).toBe(managedUrl);
    }
  });
  it("保留既有TEXT广告UUID大小写，路径与创建请求使用同一精确身份", () => {
    const upperAdId = adId.toUpperCase();
    const upperUrl = managedUrl.replace(adId, upperAdId);
    const input = CreateHomeAdInput.parse({
      ...fields,
      id: upperAdId,
      imageUrl: upperUrl,
    });
    expect(input.id).toBe(upperAdId);
    expect(parseHomeAdImageUrl(input.imageUrl)?.adId).toBe(input.id);
    expect(homeAdImageUrl(upperAdId, imageId)).toBe(upperUrl);
    expect(homeAdImagePreviewUrl(upperUrl)).toBe(
      previewUrl.replace(adId, upperAdId),
    );
    expect(PublicAdImageUrl.parse(upperUrl)).toBe(upperUrl);
    expect(CreateHomeAdInput.parse({ ...input, id: adId }).id).not.toBe(
      input.id,
    );
    expect(parseHomeAdImageUrl(managedUrl)?.adId).not.toBe(input.id);
    expect(
      UpdateHomeAdInput.parse({
        ...fields,
        imageUrl: managedUrl,
        status: "live",
        revision: 1,
      }).imageUrl,
    ).toBe(managedUrl);
  });
  it("上传响应只接受绑定的WebP路径和可用元数据，不容许原文件与存储键", () => {
    const value = {
      id: imageId,
      adId,
      status: "ready",
      imageUrl: managedUrl,
      previewUrl,
      width: 2048,
      height: 1024,
      bytes: 8192,
      mime: "image/webp",
    };
    expect(HomeAdImageView.parse(value)).toEqual(value);
    expect(
      HomeAdImageView.parse({
        ...value,
        adId: adId.toUpperCase(),
        imageUrl: managedUrl.replace(adId, adId.toUpperCase()),
        previewUrl: previewUrl.replace(adId, adId.toUpperCase()),
      }).adId,
    ).toBe(adId.toUpperCase());
    for (const changes of [
      { status: "pending" },
      { status: "failed" },
      { mime: "image/png" },
      { imageUrl: fields.imageUrl },
      { previewUrl: managedUrl },
      { adId: imageId },
      { adId: adId.toUpperCase() },
      { id: adId },
      { id: imageId.toUpperCase() },
      { objectKey: "private/home-ads/original.png" },
      { originalUrl: "https://example.com/original.png" },
      { width: 0 },
      { width: 2049 },
      { height: 0.5 },
      { height: 2049 },
      { bytes: 0 },
      { bytes: HOME_AD_IMAGE_MAX_BYTES + 1 },
    ])
      expect(
        HomeAdImageView.safeParse({ ...value, ...changes }).success,
        JSON.stringify(changes),
      ).toBe(false);
  });
});
