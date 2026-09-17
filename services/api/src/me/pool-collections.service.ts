import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  PoolCollectionQuery,
  PoolCollectionState,
  RecordPoolView,
  SetPoolFavorite,
  type PoolCollectionPage,
} from "@lumio/shared";
import { CatalogService } from "../catalog/catalog.service";
import { PrismaService } from "../prisma/prisma.service";

const MAX_FAVORITES = 1000;
const MAX_HISTORY = 50;
const newestFirst = [{ recordedAt: "desc" }, { poolId: "asc" }] as const;

@Injectable()
export class PoolCollectionsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  private poolId(value: string): string {
    const parsed = PoolCollectionState.shape.poolId.safeParse(value);
    if (!parsed.success || /[\u0000-\u001f\u007f]/.test(value))
      throw new BadRequestException("奖池编号无效");
    return parsed.data;
  }

  private async lockUser(tx: Prisma.TransactionClient, userId: string) {
    // Serializes account marks and conflicts with deletion's FOR UPDATE while
    // allowing foreign-key KEY SHARE locks from draws already holding Pool.
    // Recheck after acquiring it: a request may have passed JWT before deletion.
    const [user] = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
      SELECT "deletedAt" FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
    if (!user || user.deletedAt)
      throw new UnauthorizedException("账号不存在或已注销");
  }

  private async state(
    tx: Prisma.TransactionClient,
    userId: string,
    poolId: string,
  ) {
    const where = { userId_poolId: { userId, poolId } };
    const [favorite, history] = await Promise.all([
      tx.userPoolFavorite.findUnique({ where }),
      tx.userPoolHistory.findUnique({ where }),
    ]);
    return {
      poolId,
      favorite: Boolean(favorite),
      viewedAt: history?.recordedAt.toISOString() ?? null,
    };
  }

  private async requireVisible(tx: Prisma.TransactionClient, poolId: string) {
    // Publishing takes the Pool row lock before changing the current version.
    // Keep it stable until this account operation commits, without locking any
    // draft, product or creator rows in the opposite order to publication.
    await tx.$queryRaw`SELECT id FROM "Pool" WHERE id = ${poolId} FOR SHARE`;
    await this.catalog.getPool(poolId, new Date(), tx);
  }

  async list(userId: string, value: unknown): Promise<PoolCollectionPage> {
    const parsed = PoolCollectionQuery.safeParse(value);
    if (!parsed.success) throw new BadRequestException("收藏列表参数无效");
    const { kind, page, pageSize } = parsed.data;
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const args = {
        where: { userId },
        orderBy: [...newestFirst],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { poolId: true, recordedAt: true },
      };
      const [rows, total] =
        kind === "favorites"
          ? await Promise.all([
              tx.userPoolFavorite.findMany(args),
              tx.userPoolFavorite.count({ where: { userId } }),
            ])
          : await Promise.all([
              tx.userPoolHistory.findMany(args),
              tx.userPoolHistory.count({ where: { userId } }),
            ]);
      // Do not join/filter the public catalog: hidden pools remain recognizable
      // as unavailable items without exposing their private metadata.
      return {
        items: rows.map((row) => ({
          poolId: row.poolId,
          recordedAt: row.recordedAt.toISOString(),
        })),
        total,
        page,
        pageSize,
      };
    });
  }

  async get(userId: string, value: string): Promise<PoolCollectionState> {
    const poolId = this.poolId(value);
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      return this.state(tx, userId, poolId);
    });
  }

  async setFavorite(
    userId: string,
    value: string,
    body: unknown,
  ): Promise<PoolCollectionState> {
    const poolId = this.poolId(value);
    const parsed = SetPoolFavorite.safeParse(body);
    if (!parsed.success) throw new BadRequestException("收藏操作参数无效");
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      if (!parsed.data.favorite) {
        // Clearing a hidden, deleted or never-favorited id is a safe no-op.
        await tx.userPoolFavorite.deleteMany({ where: { userId, poolId } });
      } else {
        await this.requireVisible(tx, poolId);
        const where = { userId_poolId: { userId, poolId } };
        const prior = await tx.userPoolFavorite.findUnique({ where });
        if (!prior) {
          if (
            (await tx.userPoolFavorite.count({ where: { userId } })) >=
            MAX_FAVORITES
          )
            throw new HttpException(
              "收藏最多保留 1000 个奖池，请先取消部分收藏",
              422,
            );
          await tx.userPoolFavorite.create({ data: { userId, poolId } });
        }
      }
      return this.state(tx, userId, poolId);
    });
  }

  async recordView(
    userId: string,
    value: string,
    body: unknown,
  ): Promise<PoolCollectionState> {
    const poolId = this.poolId(value);
    if (!RecordPoolView.safeParse(body).success)
      throw new BadRequestException("浏览记录参数无效");
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await this.requireVisible(tx, poolId);
      const newest = await tx.userPoolHistory.findFirst({
        where: { userId },
        orderBy: [...newestFirst],
        select: { recordedAt: true },
      });
      // PostgreSQL's column precision is milliseconds. Serialize and advance the
      // mark so simultaneous visits have an unambiguous most-recent 50 order.
      const recordedAt = new Date(
        Math.max(Date.now(), (newest?.recordedAt.getTime() ?? 0) + 1),
      );
      await tx.userPoolHistory.upsert({
        where: { userId_poolId: { userId, poolId } },
        create: { userId, poolId, recordedAt },
        update: { recordedAt },
      });
      const retained = await tx.userPoolHistory.findMany({
        where: { userId },
        orderBy: [...newestFirst],
        take: MAX_HISTORY,
        select: { poolId: true },
      });
      await tx.userPoolHistory.deleteMany({
        where: { userId, poolId: { notIn: retained.map((row) => row.poolId) } },
      });
      return this.state(tx, userId, poolId);
    });
  }
}
