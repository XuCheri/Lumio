import { z } from "zod";
import { ArtistCredit, CatalogMerchant } from "./attribution-contract";

// Only server-written, validated snapshots enter the published catalogue or drawing engine.
// Object keys never appear here or in public DTOs.
export const PoolPublication = z
  .object({
    title: z.string().min(1),
    merchant: CatalogMerchant,
    tier: z.enum(["standard", "limited", "daily_free"]),
    currency: z.enum(["diamond", "gacha_ticket"]),
    unitPriceAmount: z.number().int().nonnegative(),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
    pityEvery: z.number().int().positive().nullable(),
    themes: z.array(z.string()),
    previousPoolRevision: z.number().int().nonnegative(),
  })
  .strict();
export const ItemPublication = z
  .object({
    productId: z.string().min(1),
    title: z.string().min(1),
    category: z.string().min(1),
    deliveryType: z.literal("image"),
    artists: z.array(ArtistCredit).min(1),
    commercialAllowed: z.boolean(),
    uploadId: z.string().min(1),
    originalVariantId: z.string().min(1),
    previewVariantId: z.string().min(1),
  })
  .strict();
