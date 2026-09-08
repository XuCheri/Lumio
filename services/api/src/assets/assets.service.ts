import { productArtistsInclude } from "../catalog/attribution";
import { ArtistCredit, CatalogMerchant } from "@lumio/shared";
import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { mapOwnedAsset, type OwnedRecord } from "./assets.mapper";
import type { EntitlementDto, OwnedAssetDto } from "./dto";

@Injectable()
export class AssetsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listOwned(userId: string): Promise<OwnedAssetDto[]> {
    const owned = await this.prisma.owned.findMany({
      where: { userId },
      include: {
        item: { include: { product: { include: productArtistsInclude } } },
      },
      orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
    });
    return (owned as OwnedRecord[]).map(mapOwnedAsset);
  }

  async listEntitlements(userId: string): Promise<EntitlementDto[]> {
    const rows = await this.prisma.entitlement.findMany({
      where: { userId },
      orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      productId: row.productId,
      title: row.title,
      artists: ArtistCredit.array().parse(row.artistsSnapshot),
      merchant: CatalogMerchant.nullable().parse(row.merchantSnapshot),
      deliveryType: asDelivery(row.deliveryType),
      license: row.license,
      thumbUrl: row.thumbUrl,
      status: row.status,
      traceId: row.traceId,
      sha256: row.sha256 ?? undefined,
      kind: row.kind,
      remainingUses: row.remainingUses ?? undefined,
      expiresAt: row.expiresAt?.toISOString(),
      acquiredAt: row.acquiredAt.toISOString(),
    }));
  }
}

const DELIVERIES = [
  "image",
  "watermark_pack",
  "watermark_flow",
  "psd_package",
  "live2d_package",
  "bundle",
] as const;

function asDelivery(value: string): EntitlementDto["deliveryType"] {
  return (DELIVERIES as readonly string[]).includes(value)
    ? (value as EntitlementDto["deliveryType"])
    : "image";
}
