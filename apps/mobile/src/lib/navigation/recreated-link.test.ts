import { describe, expect, it, vi } from "vitest";
import { recreatedLinkPath, recoverActivityLink } from "./recreated-link";

describe("recreated Android activity links", () => {
  it.each([
    [
      "lumio://watermark/editor?draftId=a%2Fb&title=%E6%B0%B4%26%E5%8D%B0#layers",
      "/watermark/editor?draftId=a%2Fb&title=%E6%B0%B4%26%E5%8D%B0#layers",
    ],
    ["lumio:///watermark/renders", "/watermark/renders"],
    ["lumio://", "/"],
    ["LUMIO://watermark/editor?fresh=one", "/watermark/editor?fresh=one"],
  ])("preserves the local destination of %s", (url, path) => {
    expect(recreatedLinkPath(url)).toBe(path);
  });

  it.each([
    "https://example.com",
    "javascript:alert(1)",
    "lumio:watermark/editor",
    "lumio://user:pass@watermark/editor",
    "lumio://watermark:123/editor",
    "lumio:////example.com",
    "lumio:///%2fexample.com",
    "lumio:///watermark%5ceditor",
    "lumio://watermark/%00",
    "lumio://watermark/%",
    "lumio://watermark/\neditor",
    `lumio://watermark/editor?x=${"x".repeat(8192)}`,
  ])("does not navigate from an invalid or foreign URL", (url) => {
    expect(recreatedLinkPath(url)).toBeNull();
  });

  it("leaves the pending intent unconsumed until the navigator is ready", () => {
    const store = {
      takeRecreatedLink: vi
        .fn()
        .mockReturnValueOnce({ id: "new", url: "lumio://watermark/editor" })
        .mockReturnValue(null),
    };
    const navigate = vi.fn();
    recoverActivityLink(store, false, navigate);
    expect(store.takeRecreatedLink).not.toHaveBeenCalled();
    recoverActivityLink(store, true, navigate);
    recoverActivityLink(store, true, navigate);
    expect(navigate.mock.calls).toEqual([["/watermark/editor"]]);
  });

  it("does not navigate on other platforms, an ordinary resume, or a foreign link", () => {
    const navigate = vi.fn();
    recoverActivityLink(null, true, navigate);
    recoverActivityLink({ takeRecreatedLink: () => null }, true, navigate);
    recoverActivityLink(
      {
        takeRecreatedLink: () => ({
          id: "foreign",
          url: "https://example.com",
        }),
      },
      true,
      navigate,
    );
    expect(navigate).not.toHaveBeenCalled();
  });
});
