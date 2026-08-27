import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { mapOwnedAsset, type OwnedRecord } from "./assets.mapper";
import type { OwnedAssetDto } from "./dto";

@Injectable()
export class AssetsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listOwned(userId: string): Promise<OwnedAssetDto[]> {
    const owned = await this.prisma.owned.findMany({
      where: { userId },
      include: { item: { include: { product: true } } },
      orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
    });
    return (owned as OwnedRecord[]).map(mapOwnedAsset);
  }
}
