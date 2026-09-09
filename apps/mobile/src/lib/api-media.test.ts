import { describe, it, expect } from "vitest";
import { normalizeApiMedia } from "./api-media";
import { poolThemes } from "./pool-meta";
import { mockPools } from "@lumio/shared";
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
