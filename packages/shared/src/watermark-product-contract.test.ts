import { describe, expect, it } from "vitest";
import {
  AddWatermarkProductVersion,
  CreateWatermarkProduct,
  UpdateWatermarkProduct,
  WatermarkProductQuery,
} from "./watermark-product-contract";
import { WatermarkReviewQuery } from "./watermark-review-contract";

const id = "10000000-1000-4000-8000-100000000001";
describe("watermark product preparation boundary", () => {
  it("binds new products and versions to a reviewed source, never a client recipe or seller", () => {
    const create = { id, reviewId: id };
    expect(CreateWatermarkProduct.parse(create)).toEqual(create);
    for (const extra of [
      { recipe: {} },
      { userId: id },
      { price: 1 },
      { status: "live" },
      { reviewId: "" },
    ]) {
      expect(
        CreateWatermarkProduct.safeParse({ ...create, ...extra }).success,
      ).toBe(false);
    }
    const version = { requestId: id, revision: 2, reviewId: id };
    expect(AddWatermarkProductVersion.parse(version)).toEqual(version);
    for (const extra of [
      { revision: 0 },
      { sourceRevisionId: id },
      { version: 3 },
      { requestId: "" },
    ]) {
      expect(
        AddWatermarkProductVersion.safeParse({ ...version, ...extra }).success,
      ).toBe(false);
    }
  });
  it("requires bounded meaningful metadata and an operation identity, without commercial defaults", () => {
    const input = {
      requestId: id,
      revision: 1,
      title: "  原创签名  ",
      description: "  横竖图适配说明  ",
      status: "draft",
    };
    expect(UpdateWatermarkProduct.parse(input)).toMatchObject({
      title: "原创签名",
      description: "横竖图适配说明",
    });
    expect(
      UpdateWatermarkProduct.parse({ ...input, status: "archived" }).status,
    ).toBe("archived");
    for (const extra of [
      { title: " " },
      { title: "字".repeat(81) },
      { description: "字".repeat(2001) },
      { description: " " },
      { status: "live" },
      { priceDiamonds: 1 },
      { entitlementKind: "perpetual_unlimited" },
      { revision: 1.5 },
      { revision: 2147483647 },
    ]) {
      expect(
        UpdateWatermarkProduct.safeParse({ ...input, ...extra }).success,
      ).toBe(false);
    }
  });
  it("bounds paginated queries and identifies the exact author draft for version selection", () => {
    expect(WatermarkProductQuery.parse({ draftId: id })).toEqual({
      draftId: id,
      page: 1,
      pageSize: 20,
    });
    expect(
      WatermarkReviewQuery.parse({ draftId: id, status: "approved" }).draftId,
    ).toBe(id);
    for (const extra of [
      { page: 0 },
      { pageSize: 51 },
      { draftId: "guess" },
      { q: "字".repeat(81) },
    ]) {
      expect(WatermarkProductQuery.safeParse(extra).success).toBe(false);
    }
  });
});
