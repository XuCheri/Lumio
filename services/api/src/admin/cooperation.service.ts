import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { SetCooperationInput, type SupplyProfileType } from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import type { CooperationQueryDto } from "./cooperation.dto";

const include = { merchant: true, artist: true } as const;
type Relation = Prisma.MerchantArtistGetPayload<{ include: typeof include }>;
const dated = <T extends { createdAt: Date; updatedAt: Date }>(record: T) => ({
  ...record,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
});
const view = (record: Relation) => ({
  ...dated(record),
  merchant: dated(record.merchant),
  artist: dated(record.artist),
});
const changed = () => new ConflictException("合作关系已变化，请刷新后重试");

@Injectable()
export class CooperationService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async profiles(
    tx: Prisma.TransactionClient,
    merchantId: string,
    artistId: string,
  ) {
    const merchant = await tx.merchant.findUnique({
      where: { id: merchantId },
    });
    const artist = await tx.artist.findUnique({ where: { id: artistId } });
    if (!merchant || !artist)
      throw new NotFoundException("商家或画师资料不存在");
    return { merchant, artist };
  }

  async get(merchantId: string, artistId: string) {
    await this.profiles(this.prisma, merchantId, artistId);
    const relation = await this.prisma.merchantArtist.findUnique({
      where: { merchantId_artistId: { merchantId, artistId } },
      include,
    });
    return { relation: relation ? view(relation) : null };
  }

  async list(kind: SupplyProfileType, id: string, query: CooperationQueryDto) {
    const merchant = kind === "merchants";
    const where: Prisma.MerchantArtistWhereInput = {
      ...(merchant ? { merchantId: id } : { artistId: id }),
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            [merchant ? "artist" : "merchant"]: {
              displayName: { contains: query.q, mode: "insensitive" },
            },
          }
        : {}),
    };
    return this.prisma.$transaction(
      async (tx) => {
        const profile = merchant
          ? await tx.merchant.findUnique({ where: { id } })
          : await tx.artist.findUnique({ where: { id } });
        if (!profile) throw new NotFoundException("资料不存在");
        const items = await tx.merchantArtist.findMany({
          where,
          include,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        });
        const total = await tx.merchantArtist.count({ where });
        return {
          items: items.map(view),
          total,
          page: query.page,
          pageSize: query.pageSize,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async set(
    merchantId: string,
    artistId: string,
    input: SetCooperationInput,
    actorId: string,
  ) {
    if (!SetCooperationInput.safeParse(input).success)
      throw new BadRequestException("关系状态或版本不合法");
    return this.prisma.$transaction(async (tx) => {
      // 锁顺序固定为商家→画师，也与资料归档的 UPDATE 串行；并发首次关联不产生重复行。
      await tx.$queryRaw`SELECT id FROM "Merchant" WHERE id = ${merchantId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Artist" WHERE id = ${artistId} FOR UPDATE`;
      const { merchant, artist } = await this.profiles(
        tx,
        merchantId,
        artistId,
      );
      const where = { merchantId_artistId: { merchantId, artistId } };
      const before = await tx.merchantArtist.findUnique({ where, include });
      if (before) {
        if (before.revision !== input.revision) {
          // 同一个目标状态的紧邻重试可重放；已解除又恢复等后续版本不能被旧请求覆盖。
          if (
            before.revision === input.revision + 1 &&
            before.status === input.status
          )
            return view(before);
          throw changed();
        }
        if (before.status === input.status) return view(before);
      } else if (input.revision !== 0) throw changed();
      if (
        input.status === "linked" &&
        (merchant.status !== "active" || artist.status !== "active")
      )
        throw new ConflictException(
          "已归档的资料无法新增或恢复关联，请先恢复资料",
        );
      const after = before
        ? await tx.merchantArtist.update({
            where,
            data: { status: input.status, revision: { increment: 1 } },
            include,
          })
        : await tx.merchantArtist.create({
            data: { merchantId, artistId },
            include,
          });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          targetId: after.id,
          action: `cooperation.${input.status}`,
          details: { before: before ? view(before) : null, after: view(after) },
        },
      });
      return view(after);
    });
  }
}
