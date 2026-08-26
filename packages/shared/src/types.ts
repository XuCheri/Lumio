import type { z } from "zod";
import * as S from "./schema";

/** 从 zod schema 推断的领域类型（单一事实来源） */
export type ProductCategory = z.infer<typeof S.ProductCategory>;
export type DeliveryType = z.infer<typeof S.DeliveryType>;
export type FileVariantKind = z.infer<typeof S.FileVariantKind>;
export type ProductStatus = z.infer<typeof S.ProductStatus>;
export type CreatorModel = z.infer<typeof S.CreatorModel>;
export type Rarity = z.infer<typeof S.Rarity>;
export type DrawMode = z.infer<typeof S.DrawMode>;
export type PoolTier = z.infer<typeof S.PoolTier>;
export type PoolStatus = z.infer<typeof S.PoolStatus>;
export type PaymentChannel = z.infer<typeof S.PaymentChannel>;
export type CurrencyKind = z.infer<typeof S.CurrencyKind>;
export type OrderStatus = z.infer<typeof S.OrderStatus>;
export type LedgerEntryType = z.infer<typeof S.LedgerEntryType>;
export type RelationshipType = z.infer<typeof S.RelationshipType>;
export type RelationshipStatus = z.infer<typeof S.RelationshipStatus>;
export type AuthProvider = z.infer<typeof S.AuthProvider>;
export type CopyrightCaseStatus = z.infer<typeof S.CopyrightCaseStatus>;
export type RiskAction = z.infer<typeof S.RiskAction>;

export type User = z.infer<typeof S.User>;
export type Creator = z.infer<typeof S.Creator>;
export type FileVariant = z.infer<typeof S.FileVariant>;
export type Product = z.infer<typeof S.Product>;
export type GachaItem = z.infer<typeof S.GachaItem>;
export type GachaPoolVersion = z.infer<typeof S.GachaPoolVersion>;
export type GachaPool = z.infer<typeof S.GachaPool>;
export type GachaDrawResultItem = z.infer<typeof S.GachaDrawResultItem>;
export type GachaDraw = z.infer<typeof S.GachaDraw>;
export type Entitlement = z.infer<typeof S.Entitlement>;
export type Order = z.infer<typeof S.Order>;
export type Wallet = z.infer<typeof S.Wallet>;
export type Post = z.infer<typeof S.Post>;
export type Relationship = z.infer<typeof S.Relationship>;
export type WatermarkTemplate = z.infer<typeof S.WatermarkTemplate>;
export type CopyrightCase = z.infer<typeof S.CopyrightCase>;
export type HomeFeed = z.infer<typeof S.HomeFeed>;

// 水印流程
export type EntitlementKind = z.infer<typeof S.EntitlementKind>;
export type WatermarkBlendMode = z.infer<typeof S.WatermarkBlendMode>;
export type SizeBasis = z.infer<typeof S.SizeBasis>;
export type WatermarkSlotKind = z.infer<typeof S.WatermarkSlotKind>;
export type WatermarkLayerEffect = z.infer<typeof S.WatermarkLayerEffect>;
export type WatermarkLayerContent = z.infer<typeof S.WatermarkLayerContent>;
export type LayerTransform = z.infer<typeof S.LayerTransform>;
export type WatermarkLayer = z.infer<typeof S.WatermarkLayer>;
export type WatermarkDoc = z.infer<typeof S.WatermarkDoc>;
export type WatermarkSlot = z.infer<typeof S.WatermarkSlot>;
export type WatermarkTestSize = z.infer<typeof S.WatermarkTestSize>;
export type WatermarkFlowMeta = z.infer<typeof S.WatermarkFlowMeta>;
export type WatermarkFlow = z.infer<typeof S.WatermarkFlow>;
