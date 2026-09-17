import { productArtistsInclude } from "./attribution";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { PoolStatus, type Prisma } from "@prisma/client";

import { PrismaService } from "../prisma/prisma.service";
import {
  mapCatalogCreator,
  mapCatalogPool,
  mapCatalogProduct,
  catalogItemProduct,
  type CatalogPoolRecord,
} from "./catalog.mapper";
import type {
  CatalogCreatorDto,
  CatalogHomeDto,
  CatalogPoolDto,
  CatalogProductDto,
} from "./dto";

const ACTIVE_STATUSES = [PoolStatus.live, PoolStatus.ending_soon];

const CATEGORIES: CatalogHomeDto["categories"] = [
  { category: "avatar", label: "头像" },
  { category: "wallpaper", label: "壁纸" },
  { category: "couple", label: "情侣款" },
  { category: "bestie", label: "闺蜜款" },
  { category: "illustration", label: "插画" },
  { category: "live2d", label: "Live2D" },
];

@Injectable()
export class CatalogService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private activePoolWhere(now: Date): Prisma.PoolWhereInput {
    return {
      status: { in: ACTIVE_STATUSES },
      AND: [
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { versions: { some: { isCurrent: true } } },
      ],
    };
  }

  private async loadPoolRecords(now: Date): Promise<CatalogPoolRecord[]> {
    const pools = await this.prisma.pool.findMany({
      where: this.activePoolWhere(now),
      include: {
        creator: true,
        merchant: true,
        versions: {
          where: { isCurrent: true },
          orderBy: { version: "desc" },
          take: 1,
          include: {
            items: {
              orderBy: { id: "asc" },
              include: { product: { include: productArtistsInclude } },
            },
          },
        },
      },
      orderBy: [{ soldCount: "desc" }, { createdAt: "desc" }],
    });
    return (pools as unknown as CatalogPoolRecord[]).filter(
      (pool) => mapCatalogPool(pool) !== null,
    );
  }

  async listPools(now = new Date()): Promise<CatalogPoolDto[]> {
    const records = await this.loadPoolRecords(now);
    return records
      .map(mapCatalogPool)
      .filter((pool): pool is CatalogPoolDto => pool !== null);
  }

  async getPool(
    id: string,
    now = new Date(),
    database: Prisma.TransactionClient = this.prisma,
  ): Promise<CatalogPoolDto> {
    const pool = await database.pool.findFirst({
      where: { id, ...this.activePoolWhere(now) },
      include: {
        creator: true,
        merchant: true,
        versions: {
          where: { isCurrent: true },
          orderBy: { version: "desc" },
          take: 1,
          include: {
            items: {
              orderBy: { id: "asc" },
              include: { product: { include: productArtistsInclude } },
            },
          },
        },
      },
    });
    const mapped = pool
      ? mapCatalogPool(pool as unknown as CatalogPoolRecord)
      : null;
    if (!mapped) throw new NotFoundException("奖池不存在或当前不可用");
    return mapped;
  }

  async listCreators(now = new Date()): Promise<CatalogCreatorDto[]> {
    const records = await this.loadPoolRecords(now);
    const creators = await this.prisma.creator.findMany({
      where: {
        id: {
          in: records.flatMap((pool) =>
            pool.creatorId ? [pool.creatorId] : [],
          ),
        },
      },
      orderBy: [{ followerCount: "desc" }, { createdAt: "desc" }],
    });
    return creators.map(mapCatalogCreator);
  }

  async home(now = new Date()): Promise<CatalogHomeDto> {
    const records = await this.loadPoolRecords(now);
    const pools = records
      .map(mapCatalogPool)
      .filter((pool): pool is CatalogPoolDto => pool !== null);

    const creatorById = new Map(
      records.flatMap((pool) =>
        pool.creator ? [[pool.creator.id, pool.creator] as const] : [],
      ),
    );
    const productById = new Map<string, CatalogProductDto>();
    for (const pool of records) {
      for (const version of pool.versions) {
        for (const item of version.items) {
          const product = catalogItemProduct(item);
          if (product && !productById.has(product.id)) {
            productById.set(product.id, mapCatalogProduct(product));
          }
        }
      }
    }

    return {
      dailyFreePoolId:
        pools.find((pool) => pool.tier === "daily_free")?.id ?? "",
      featuredPools: pools.filter((pool) => pool.tier !== "daily_free"),
      categories: CATEGORIES,
      directPicks: [...productById.values()].slice(0, 12),
      freshArtists: [
        ...new Map(
          pools.flatMap((pool) => pool.artists ?? []).map((a) => [a.id, a]),
        ).values(),
      ],
      freshCreators: [...creatorById.values()].map(mapCatalogCreator),
    };
  }
}
