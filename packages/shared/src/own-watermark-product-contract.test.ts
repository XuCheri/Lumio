import { describe, expect, it } from "vitest";
import {
  CreateOwnWatermarkProductRender,
  OwnWatermarkProductQuery,
  OwnWatermarkProductVersionQuery,
  OwnWatermarkProductVersionView,
} from "./own-watermark-product-contract";
import { WatermarkRenderSummary } from "./watermark-render-contract";
const id = "10000000-1000-4000-8000-100000000001";
describe("author fixed product version contract", () => {
  it("accepts only caller-owned input references, never recipe, ownership, pricing or another source", () => {
    expect(
      CreateOwnWatermarkProductRender.parse({ id, inputMaterialId: id }),
    ).toEqual({ id, inputMaterialId: id, slotValues: {} });
    for (const extra of [
      { userId: id },
      { productVersionId: id },
      { draftId: id },
      { draftRevision: 1 },
      { recipe: {} },
      { price: 0 },
      { entitlementId: id },
      { slotValues: { a: "x".repeat(2001) } },
    ])
      expect(
        CreateOwnWatermarkProductRender.safeParse({
          id,
          inputMaterialId: id,
          ...extra,
        }).success,
      ).toBe(false);
  });
  it("paginates products and versions without exposing an author override", () => {
    expect(OwnWatermarkProductQuery.parse({})).toEqual({
      page: 1,
      pageSize: 20,
    });
    expect(
      OwnWatermarkProductVersionQuery.parse({ page: 2, pageSize: 1 }),
    ).toEqual({ page: 2, pageSize: 1 });
    for (const query of [
      { page: 0 },
      { pageSize: 51 },
      { userId: id },
      { draftId: id },
    ])
      expect(OwnWatermarkProductQuery.safeParse(query).success).toBe(false);
    expect(
      OwnWatermarkProductVersionQuery.safeParse({ q: "guess" }).success,
    ).toBe(false);
  });
  it("keeps a version read limited to form metadata and historical source identity", () => {
    const view = OwnWatermarkProductVersionView.parse({
      id,
      version: 1,
      reviewId: id,
      sourceRevisionId: id,
      draftRevision: 1,
      title: "v1",
      description: "说明",
      createdAt: new Date().toISOString(),
      productId: id,
      draftId: id,
      productStatus: "draft",
      canRender: true,
      unavailableReason: null,
      slots: [
        {
          id: "logo",
          kind: "logoImage",
          label: "LOGO",
          required: false,
          hasDefault: true,
          defaultValue: null,
        },
      ],
      recipe: { secret: true },
    });
    expect(view.slots[0]?.hasDefault).toBe(true);
    expect("recipe" in view).toBe(false);
  });
  it("continues to accept old draft task responses while recognizing explicit fixed product sources", () => {
    const row = {
      id,
      draftId: id,
      draftRevision: 1,
      title: "旧任务",
      author: { id, nickname: "作者", active: true },
      status: "queued",
      revision: 1,
      attempts: 0,
      retries: 0,
      width: 160,
      height: 240,
      resultBytes: null,
      errorCode: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null,
    };
    expect(WatermarkRenderSummary.parse(row).sourceProduct).toBe(null);
    const sourceProduct = { id, versionId: id, version: 1, title: "v1" };
    expect(
      WatermarkRenderSummary.parse({ ...row, sourceProduct }).sourceProduct,
    ).toEqual(sourceProduct);
  });
});
