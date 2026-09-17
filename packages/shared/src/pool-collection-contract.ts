import { z } from "zod";

export const PoolCollectionKind = z.enum(["favorites", "history"]);
export type PoolCollectionKind = z.infer<typeof PoolCollectionKind>;
export const PoolCollectionQuery = z
  .object({
    kind: PoolCollectionKind,
    page: z.number().int().min(1).max(100000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict();
export type PoolCollectionQuery = z.infer<typeof PoolCollectionQuery>;

// Setting a desired state is safe to retry; a toggle would reverse a lost write.
export const SetPoolFavorite = z.object({ favorite: z.boolean() }).strict();
export type SetPoolFavorite = z.infer<typeof SetPoolFavorite>;
export const RecordPoolView = z.object({}).strict();
export type RecordPoolView = z.infer<typeof RecordPoolView>;

const poolId = z.string().min(1).max(200);
export const PoolCollectionState = z.object({
  poolId,
  favorite: z.boolean(),
  viewedAt: z.string().datetime().nullable(),
});
export type PoolCollectionState = z.infer<typeof PoolCollectionState>;
export const PoolCollectionEntry = z.object({
  poolId,
  recordedAt: z.string().datetime(),
});
export type PoolCollectionEntry = z.infer<typeof PoolCollectionEntry>;
export const PoolCollectionPage = z.object({
  items: z.array(PoolCollectionEntry),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(50),
});
export type PoolCollectionPage = z.infer<typeof PoolCollectionPage>;
