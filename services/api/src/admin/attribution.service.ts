import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  SetPoolMerchantInput,
  SetProductArtistsInput,
  type AttributionKind,
  type AttributionRecord,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import type { AttributionQueryDto } from "./attribution.dto";

import {
  productArtistsInclude,
  artistCredits,
  merchantView,
} from "../catalog/attribution";
const productView = (
  p: Prisma.ProductGetPayload<{ include: typeof productArtistsInclude }>,
): AttributionRecord => ({
  id: p.id,
  title: p.title,
  revision: p.attributionRevision,
  artists: artistCredits(p),
  merchant: null,
  legacyLabel: null,
});
const poolView = (
  p: Prisma.PoolGetPayload<{ include: { merchant: true } }>,
): AttributionRecord => ({
  id: p.id,
  title: p.title,
  revision: p.attributionRevision,
  artists: [],
  merchant: merchantView(p.merchant),
  legacyLabel: p.shopName,
});
const conflict = () =>
  new ConflictException("归属或署名已被其他操作修改，请重新载入后重试");

@Injectable()
export class AttributionService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(kind: AttributionKind, query: AttributionQueryDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const title = query.q
          ? { contains: query.q, mode: "insensitive" as const }
          : undefined;
        const paging = {
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          orderBy: [{ createdAt: "desc" as const }, { id: "asc" as const }],
        };
        if (kind === "products") {
          const where: Prisma.ProductWhereInput = {
            title,
            ...(query.unmapped ? { artists: { none: {} } } : {}),
          };
          return {
            items: (
              await tx.product.findMany({
                where,
                ...paging,
                include: productArtistsInclude,
              })
            ).map(productView),
            total: await tx.product.count({ where }),
            page: query.page,
            pageSize: query.pageSize,
          };
        }
        const where: Prisma.PoolWhereInput = {
          title,
          ...(query.unmapped ? { merchantId: null } : {}),
        };
        return {
          items: (
            await tx.pool.findMany({
              where,
              ...paging,
              include: { merchant: true },
            })
          ).map(poolView),
          total: await tx.pool.count({ where }),
          page: query.page,
          pageSize: query.pageSize,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(
    kind: AttributionKind,
    id: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<AttributionRecord> {
    const record =
      kind === "products"
        ? await tx.product
            .findUnique({ where: { id }, include: productArtistsInclude })
            .then((p) => p && productView(p))
        : await tx.pool
            .findUnique({ where: { id }, include: { merchant: true } })
            .then((p) => p && poolView(p));
    if (!record) throw new NotFoundException("作品或奖池不存在");
    return record;
  }

  async setArtists(id: string, input: SetProductArtistsInput, actorId: string) {
    if (!SetProductArtistsInput.safeParse(input).success)
      throw new BadRequestException("署名或版本不合法");
    return this.prisma.$transaction(async (tx) => {
      // 按 ID 排序锁画师，避免多作品同时编辑时顺序相反，并与资料归档串行。
      for (const artistId of [...input.artistIds].sort())
        await tx.$queryRaw`SELECT id FROM "Artist" WHERE id = ${artistId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE`;
      const before = await this.get("products", id, tx);
      const same =
        JSON.stringify(before.artists.map((a) => a.id)) ===
        JSON.stringify(input.artistIds);
      if (before.revision !== input.revision) {
        if (same && before.revision === input.revision + 1) return before;
        throw conflict();
      }
      if (same) return before;
      const profiles = await tx.artist.findMany({
        where: { id: { in: input.artistIds } },
      });
      if (profiles.length !== input.artistIds.length)
        throw new NotFoundException("选择的画师不存在");
      const existing = new Set(before.artists.map((a) => a.id));
      if (profiles.some((a) => a.status !== "active" && !existing.has(a.id)))
        throw new ConflictException("已归档画师不能新增署名，请先恢复资料");
      await tx.productArtist.deleteMany({ where: { productId: id } });
      await tx.productArtist.createMany({
        data: input.artistIds.map((artistId, position) => ({
          productId: id,
          artistId,
          position,
        })),
      });
      await tx.product.update({
        where: { id },
        data: { attributionRevision: { increment: 1 } },
      });
      const after = await this.get("products", id, tx);
      await this.audit(tx, actorId, "product.artists", before, after);
      return after;
    });
  }

  async setMerchant(id: string, input: SetPoolMerchantInput, actorId: string) {
    if (!SetPoolMerchantInput.safeParse(input).success)
      throw new BadRequestException("商家或版本不合法");
    return this.prisma.$transaction(async (tx) => {
      if (input.merchantId)
        await tx.$queryRaw`SELECT id FROM "Merchant" WHERE id = ${input.merchantId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Pool" WHERE id = ${id} FOR UPDATE`;
      const managed = await tx.pool.findUnique({
        where: { id },
        select: { sourceDraftId: true },
      });
      if (managed?.sourceDraftId)
        throw new ConflictException("请在奖池筹备中修改商家并发布新版本");
      const before = await this.get("pools", id, tx);
      const same = (before.merchant?.id ?? null) === input.merchantId;
      if (before.revision !== input.revision) {
        if (same && before.revision === input.revision + 1) return before;
        throw conflict();
      }
      if (same) return before;
      if (input.merchantId) {
        const merchant = await tx.merchant.findUnique({
          where: { id: input.merchantId },
        });
        if (!merchant) throw new NotFoundException("选择的商家不存在");
        if (merchant.status !== "active")
          throw new ConflictException("已归档商家不能新增归属，请先恢复资料");
      }
      await tx.pool.update({
        where: { id },
        data: {
          merchantId: input.merchantId,
          attributionRevision: { increment: 1 },
        },
      });
      const after = await this.get("pools", id, tx);
      await this.audit(tx, actorId, "pool.merchant", before, after);
      return after;
    });
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: string,
    action: string,
    before: AttributionRecord,
    after: AttributionRecord,
  ) {
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action,
        targetId: after.id,
        details: { before, after } as unknown as Prisma.InputJsonValue,
      },
    });
  }
}
