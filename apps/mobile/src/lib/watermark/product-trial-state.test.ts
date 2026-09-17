import { describe, expect, it } from "vitest";
import type { OwnWatermarkProductInput } from "@lumio/shared";
import {
  createTrialAttempt,
  restoreTrialSelection,
  sameTrialScope,
  trialInputError,
} from "./product-trial-state";
import { selectionRoute } from "./selection-context";
const scope = {
  userId: "author",
  epoch: 3,
  productId: "product",
  versionId: "v1",
};
const text: OwnWatermarkProductInput = {
  id: "text",
  kind: "text",
  label: "署名",
  required: true,
  hasDefault: false,
  defaultValue: null,
};
const logo: OwnWatermarkProductInput = {
  id: "logo",
  kind: "logoImage",
  label: "标志",
  required: true,
  hasDefault: false,
  defaultValue: null,
};
const color: OwnWatermarkProductInput = {
  id: "color",
  kind: "color",
  label: "颜色",
  required: true,
  hasDefault: true,
  defaultValue: "#ffffff",
};
const context = { scope, img: null, values: { text: "我" }, logos: {} };
describe("author product trials", () => {
  it("retains exact submitted operation across lost response and rejects another account, epoch or version", () => {
    const input = {
      id: "request",
      inputMaterialId: "base",
      slotValues: { text: "第一次" },
    };
    const attempt = createTrialAttempt(scope, input);
    input.slotValues.text = "随后修改";
    expect(attempt.body.slotValues.text).toBe("第一次");
    expect(attempt.isCurrent({ ...scope })).toBe(true);
    for (const changed of [
      { userId: "another" },
      { epoch: 4 },
      { versionId: "v2" },
      { productId: "another" },
    ])
      expect(attempt.isCurrent({ ...scope, ...changed })).toBe(false);
    expect(sameTrialScope(scope, { ...scope, epoch: 4 })).toBe(false);
  });
  it("restores the same source after process recreation but never another account/product/version", () => {
    expect(
      restoreTrialSelection(context, { ...scope, epoch: 1 }, [text, logo]),
    ).toMatchObject({ values: { text: "我" }, img: null });
    for (const changed of [
      { userId: "another" },
      { versionId: "v2" },
      { productId: "another" },
    ])
      expect(() =>
        restoreTrialSelection(context, { ...scope, ...changed }, [text, logo]),
      ).toThrow("改变");
  });
  it("rejects stale slot ids and malformed private images during recovery", () => {
    expect(() =>
      restoreTrialSelection({ ...context, values: { unknown: "x" } }, scope, [
        text,
      ]),
    ).toThrow("失效");
    expect(() =>
      restoreTrialSelection(
        { ...context, logos: { logo: "https://elsewhere/image.png" } },
        scope,
        [text, logo],
      ),
    ).toThrow();
  });
  it("requires declared inputs and validates color; server defaults satisfy required slots", () => {
    expect(trialInputError([text, logo, color], {}, {})).toBe("请填写署名");
    expect(trialInputError([text, logo, color], { text: "a" }, {})).toBe(
      "请填写标志",
    );
    expect(
      trialInputError([text, logo, color], { text: "a" }, { logo: "image" }),
    ).toBeNull();
    expect(trialInputError([color], { color: "#fff" }, {})).toContain(
      "#RRGGBB",
    );
    expect(trialInputError([color], { color: "#11223344" }, {})).toBeNull();
    expect(trialInputError([{ ...logo, hasDefault: true }], {}, {})).toBeNull();
  });
  it("binds picker recovery to both fixed product and version, encoding params", () => {
    expect(
      selectionRoute("/watermark/product-apply", {
        versionId: "v/1",
        productId: "p a",
      }),
    ).toBe("/watermark/product-apply?productId=p%20a&versionId=v%2F1");
  });
});
