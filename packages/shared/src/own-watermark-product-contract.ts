import { z } from "zod";
import {
  WatermarkProductQuery,
  WatermarkProductSummary,
  WatermarkProductVersionSummary,
  WatermarkProductStatus,
} from "./watermark-product-contract";
import { CreateWatermarkRender } from "./watermark-render-contract";

// Author-only preparation. This contract never grants a buyer license or exposes
// a recipe, its layer tree, or fixed material references to a product caller.
export const OwnWatermarkProductQuery = WatermarkProductQuery.omit({
  draftId: true,
});
export type OwnWatermarkProductQuery = z.infer<typeof OwnWatermarkProductQuery>;
const availability = {
  canRender: z.boolean(),
  unavailableReason: z.string().nullable(),
};
export const OwnWatermarkProductSummary =
  WatermarkProductSummary.extend(availability);
export type OwnWatermarkProductSummary = z.infer<
  typeof OwnWatermarkProductSummary
>;
export const OwnWatermarkProductPage = z.object({
  items: z.array(OwnWatermarkProductSummary),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});
export type OwnWatermarkProductPage = z.infer<typeof OwnWatermarkProductPage>;
export const OwnWatermarkProductView = OwnWatermarkProductSummary.extend({
  versions: z.array(WatermarkProductVersionSummary).min(1).max(20),
});
export type OwnWatermarkProductView = z.infer<typeof OwnWatermarkProductView>;
export const OwnWatermarkProductInput = z.object({
  id: z.string(),
  kind: z.enum(["text", "color", "logoImage"]),
  label: z.string(),
  required: z.boolean(),
  hasDefault: z.boolean(),
  // Image defaults stay server-side; text/color defaults may populate the form.
  defaultValue: z.string().nullable(),
});
export type OwnWatermarkProductInput = z.infer<typeof OwnWatermarkProductInput>;
export const OwnWatermarkProductVersionView =
  WatermarkProductVersionSummary.extend({
    productId: z.string().uuid(),
    draftId: z.string().uuid(),
    productStatus: WatermarkProductStatus,
    ...availability,
    slots: z.array(OwnWatermarkProductInput).max(119),
  });
export type OwnWatermarkProductVersionView = z.infer<
  typeof OwnWatermarkProductVersionView
>;
export const CreateOwnWatermarkProductRender = CreateWatermarkRender.omit({
  draftId: true,
  draftRevision: true,
});
export type CreateOwnWatermarkProductRender = z.infer<
  typeof CreateOwnWatermarkProductRender
>;

export const OwnWatermarkProductVersionQuery = OwnWatermarkProductQuery.pick({
  page: true,
  pageSize: true,
});
export type OwnWatermarkProductVersionQuery = z.infer<
  typeof OwnWatermarkProductVersionQuery
>;
export const OwnWatermarkProductVersionPage = z.object({
  items: z.array(WatermarkProductVersionSummary),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});
export type OwnWatermarkProductVersionPage = z.infer<
  typeof OwnWatermarkProductVersionPage
>;
