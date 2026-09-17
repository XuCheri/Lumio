import { describe, it, expect } from "vitest";
import {
  normalizeApiMedia,
  resolveHomeAdImageUrl,
  resolveProfileAvatarUrl,
} from "./api-media";
import { poolThemes } from "./pool-meta";
import { mockPools, PublicHomeAds, PublicAdImageUrl } from "@lumio/shared";
describe("managed account avatars", () => {
  const path = "/api/profile/avatars/35a06813-3215-4b02-aa57-2c2498c4130d";
  it("only resolves canonical public avatar paths against the configured API origin", () => {
    expect(resolveProfileAvatarUrl(path, "http://10.0.2.2:8080/api")).toBe(
      "http://10.0.2.2:8080" + path,
    );
    expect(resolveProfileAvatarUrl(path, "/api")).toBe(path);
    for (const other of [
      path + "\n",
      path + "?token=x",
      path + "/../private",
      "/api/auth/me/avatars/35a06813-3215-4b02-aa57-2c2498c4130d",
      "https://cdn.test/avatar.webp",
    ])
      expect(resolveProfileAvatarUrl(other, "http://10.0.2.2:8080/api")).toBe(
        other,
      );
  });
  it("resolves a bond partner's nested avatar on native without rewriting private or unrelated paths", () => {
    const value = {
      partner: { avatarUrl: path },
      people: [
        { avatarUrl: path },
        { avatarUrl: path + "?other=1" },
        { avatarUrl: "/api/auth/me/avatars/private" },
      ],
      other: { imageUrl: path },
    };
    const resolved = normalizeApiMedia(value, "http://10.0.2.2:8080/api");
    expect(resolved.partner.avatarUrl).toBe("http://10.0.2.2:8080" + path);
    expect(resolved.people[0].avatarUrl).toBe(resolved.partner.avatarUrl);
    expect(resolved.people[1]).toEqual(value.people[1]);
    expect(resolved.people[2]).toEqual(value.people[2]);
    expect(resolved.other).toEqual(value.other);
    expect(value.partner.avatarUrl).toBe(path);
    expect(normalizeApiMedia(value, "/api")).toBe(value);
  });
});
describe("managed advertisement media", () => {
  const path =
    "/api/catalog/home-ads/ea768601-55f5-49ac-8cfa-2e2f80a15dc5/images/35a06813-3215-4b02-aa57-2c2498c4130d";
  it("validates raw feed URLs before resolving native or separately hosted H5 origins", () => {
    const feed = {
      serverTime: "2026-09-14T00:00:00.000Z",
      items: [
        {
          id: "ea768601-55f5-49ac-8cfa-2e2f80a15dc5",
          title: "广告",
          subtitle: "",
          imageUrl: path,
          placement: "hero",
          sortOrder: 0,
          targetKind: "none",
          targetId: null,
          endsAt: null,
        },
      ],
    };
    const normalized = normalizeApiMedia(feed, "http://10.0.2.2:8080/api");
    const parsed = PublicHomeAds.parse(normalized);
    expect(parsed.items[0].imageUrl).toBe(path);
    expect(
      resolveHomeAdImageUrl(
        parsed.items[0].imageUrl,
        "http://10.0.2.2:8080/api",
      ),
    ).toBe("http://10.0.2.2:8080" + path);
    expect(resolveHomeAdImageUrl(path, "https://api.litewater.cn/api")).toBe(
      "https://api.litewater.cn" + path,
    );
    expect(resolveHomeAdImageUrl(path, "/api")).toBe(path);
    expect(resolveHomeAdImageUrl(path, "")).toBe(path);
    // A local development origin is an app configuration, never an allowed submitted ad image URL.
    expect(
      PublicAdImageUrl.safeParse("http://10.0.2.2:8080" + path).success,
    ).toBe(false);
  });
  it("does not rewrite external HTTPS images or make arbitrary relative paths into trusted ad sources", () => {
    const external = "https://cdn.example.com/banner.webp?version=2";
    expect(
      resolveHomeAdImageUrl(external, "https://api.litewater.cn/api"),
    ).toBe(external);
    for (const invalid of [
      "/api/admin/home-ads/a/images/b",
      path + "/../private",
      path + "?secret=1",
      path.replace("/images/", "/images%2f"),
      "//other.example.com/ad.webp",
    ]) {
      expect(PublicAdImageUrl.safeParse(invalid).success).toBe(false);
      expect(
        resolveHomeAdImageUrl(invalid, "https://api.litewater.cn/api"),
      ).toBe(invalid);
    }
  });
});
describe("published pool media and themes", () => {
  it("resolves nested preview URLs against the actual API origin for native clients", () => {
    const value = {
      coverUrl: "/api/catalog/items/a/preview",
      items: [{ thumbUrl: "/api/catalog/items/b/preview" }],
      title: "/api/a",
      link: "https://cdn.test/a",
    };
    const result = normalizeApiMedia(value, "https://api.test/api");
    expect(result.coverUrl).toBe(
      "https://api.test/api/catalog/items/a/preview",
    );
    expect(result.items[0].thumbUrl).toBe(
      "https://api.test/api/catalog/items/b/preview",
    );
    expect(result.title).toBe(value.title);
    expect(value.coverUrl).toBe("/api/catalog/items/a/preview");
    expect(normalizeApiMedia(value, "/api")).toBe(value);
  });
  it("uses actual tags and does not invent tags for legacy pools", () => {
    expect([
      ...poolThemes({ ...mockPools[0], tier: "standard", themes: undefined }),
    ]).toEqual([]);
    expect([
      ...poolThemes({ ...mockPools[0], tier: "limited", themes: ["古风"] }),
    ]).toEqual(["古风", "限定"]);
  });
});
