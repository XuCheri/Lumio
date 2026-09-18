import {
  artistCredits,
  merchantView,
  productArtistsInclude,
} from "../catalog/attribution";
import { accountRead } from "../auth/account-read";
import {
  ArtistCredit,
  CatalogMerchant,
  AssetLibraryPageQuery,
} from "@lumio/shared";
import { itemPublication, PoolPublication } from "../catalog/publication";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { membershipPlans, type MembershipTier } from "@lumio/shared";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";
import { type DrawDto, type DrawModeValue } from "./dto";
import type {
  DrawHistoryPageDto,
  DrawProgressDto,
  DrawRecordDto,
  DrawResponseDto,
  DrawResultItemDto,
  DrawWalletDto,
} from "./response.dto";

const MAX_SERIALIZATION_RETRIES = 3;
const ACTIVE_POOL_STATUSES = new Set(["live", "ending_soon"]);
/** Postgres 序列化失败与死锁：serializable 事务下的正常结果，重试即可。 */
const RETRYABLE_SQL_STATES = new Set(["40001", "40P01"]);

/**
 * Prisma 只把部分冲突归到 P2034；`$queryRaw` 里的 SELECT ... FOR UPDATE 冲突会以
 * P2010 加 SQLSTATE 的形式抛出。两者都必须重试，否则并发抽取会漏成 500。
 */
function isRetryableTransactionError(
  error: Prisma.PrismaClientKnownRequestError,
): boolean {
  if (error.code === "P2034") return true;
  const sqlState = (error.meta as { code?: unknown } | undefined)?.code;
  return typeof sqlState === "string" && RETRYABLE_SQL_STATES.has(sqlState);
}

type WalletBalance = {
  diamonds: number;
  gachaTickets: number;
};

type CostInput = {
  mode: DrawModeValue;
  quantity: number;
  unitPriceAmount: number;
  currency: "diamond" | "gacha_ticket" | "cny";
  wallet: WalletBalance;
  membershipTier: MembershipTier;
};

export type DrawCost = { diamonds: number; tickets: number };

/**
 * 计费规则由服务端权威执行：钻石池优先以 1 张券抵 1 抽；五连会员折扣只作用于
 * 券抵扣后的钻石部分。抱盒不享五连折扣，人民币池必须走订单而不是钱包抽取。
 */
export function calculateDrawCost(input: CostInput): DrawCost {
  if (input.currency === "cny") {
    throw new UnprocessableEntityException("人民币奖池请先创建支付订单");
  }
  if (
    !Number.isSafeInteger(input.quantity) ||
    input.quantity <= 0 ||
    !Number.isSafeInteger(input.unitPriceAmount) ||
    input.unitPriceAmount < 0
  ) {
    throw new UnprocessableEntityException("奖池数量或单价配置无效");
  }
  if (input.unitPriceAmount === 0) {
    return { diamonds: 0, tickets: 0 };
  }
  if (input.currency === "gacha_ticket") {
    return {
      diamonds: 0,
      tickets: input.quantity * input.unitPriceAmount,
    };
  }

  const tickets = Math.min(input.wallet.gachaTickets, input.quantity);
  const diamondUnits = input.quantity - tickets;
  let diamonds = diamondUnits * input.unitPriceAmount;
  if (input.mode === "five" && input.membershipTier !== "none") {
    diamonds = Math.ceil(
      diamonds * membershipPlans[input.membershipTier].fiveDrawDiscount,
    );
  }
  return { diamonds, tickets };
}

export function shanghaiDateKey(date: Date): string {
  return new Date(date.getTime() + 8 * 60 * 60 * 1_000)
    .toISOString()
    .slice(0, 10);
}

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function requestHash(dto: DrawDto): string {
  return sha256(
    JSON.stringify({
      mode: dto.mode,
      poolId: dto.poolId,
      poolVersionId: dto.poolVersionId,
    }),
  );
}

function stockSnapshot(value: Prisma.JsonValue): Record<string, number> {
  if (value === null || Array.isArray(value) || typeof value !== "object") {
    throw new Error("抽取库存快照损坏");
  }
  const stock: Record<string, number> = {};
  for (const [itemId, remaining] of Object.entries(value)) {
    if (
      typeof remaining !== "number" ||
      !Number.isSafeInteger(remaining) ||
      remaining < 0
    ) {
      throw new Error("抽取库存快照损坏");
    }
    stock[itemId] = remaining;
  }
  return stock;
}

function seededUnitRandom(seed: Buffer): () => number {
  let counter = 0;
  return () => {
    const digest = createHmac("sha256", seed)
      .update(String(counter++))
      .digest();
    return digest.readUIntBE(0, 6) / 2 ** 48;
  };
}

type SelectableItem = {
  id: string;
  rate: number;
  rarity: "normal" | "rare" | "hidden";
  remainingStock: number;
};

type ProbabilityItem = {
  itemId: string;
  probability: number;
  remainingStock: number;
  weight: number;
};

type ProbabilityStep = {
  pityDue: boolean;
  position: number;
  items: ProbabilityItem[];
};

function chooseWeighted<T extends SelectableItem>(
  items: T[],
  rng: () => number,
): T {
  const eligible = items.filter(
    (item) => item.remainingStock > 0 && item.rate > 0,
  );
  const total = eligible.reduce((sum, item) => sum + item.rate, 0);
  if (eligible.length === 0 || !Number.isFinite(total) || total <= 0) {
    throw new UnprocessableEntityException("奖池概率配置无效");
  }

  let cursor = Math.min(Math.max(rng(), 0), 1 - Number.EPSILON) * total;
  for (const item of eligible) {
    if (cursor < item.rate) return item;
    cursor -= item.rate;
  }
  return eligible[eligible.length - 1]!;
}

function probabilityStep(
  items: SelectableItem[],
  position: number,
  pityDue: boolean,
): ProbabilityStep {
  const stocked = items.filter(
    (item) => item.remainingStock > 0 && item.rate > 0,
  );
  const rare = stocked.filter(
    (item) => item.rarity === "rare" || item.rarity === "hidden",
  );
  const eligible = pityDue && rare.length > 0 ? rare : stocked;
  const total = eligible.reduce((sum, item) => sum + item.rate, 0);
  if (total <= 0) {
    throw new UnprocessableEntityException("奖池概率配置无效");
  }

  return {
    pityDue: pityDue && rare.length > 0,
    position,
    items: eligible.map((item) => ({
      itemId: item.id,
      probability: item.rate / total,
      remainingStock: item.remainingStock,
      weight: item.rate,
    })),
  };
}

type TransactionClient = Prisma.TransactionClient;

type PersistedDrawWithResults = {
  id: string;
  poolId: string;
  poolVersionId: string;
  userId: string;
  mode: DrawModeValue;
  quantity: number;
  chargedDiamonds: number;
  chargedTickets: number;
  walletAfterDiamonds: number;
  walletAfterTickets: number;
  progressCollectedCount: number;
  progressPity: number;
  remainingStockSnapshot: Prisma.JsonValue;
  probabilitySnapshotHash: string;
  seedDigest: string;
  createdAt: Date;
  merchantSnapshot?: Prisma.JsonValue;
  results: Array<{
    artistsSnapshot?: Prisma.JsonValue;
    position: number;
    itemId: string;
    nameSnapshot: string;
    raritySnapshot: "normal" | "rare" | "hidden";
    thumbUrlSnapshot: string | null;
    duplicate: boolean;
  }>;
};

@Injectable()
export class GachaService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async draw(userId: string, dto: DrawDto): Promise<DrawResponseDto> {
    const hash = requestHash(dto);

    for (let attempt = 1; attempt <= MAX_SERIALIZATION_RETRIES; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          (tx) => this.drawInTransaction(tx, userId, dto, hash),
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 5_000,
            timeout: 15_000,
          },
        );
      } catch (error) {
        const knownError =
          error instanceof Prisma.PrismaClientKnownRequestError ? error : null;
        if (knownError?.code === "P2002") {
          // 另一个相同幂等键的事务刚提交时，当前事务会在唯一索引处失败。
          // 使用新的快照读取首次回执，不能把这类合法重放暴露成 500。
          const replay = await this.replayAfterUniqueConflict(
            userId,
            dto,
            hash,
          );
          if (replay) return replay;
        }
        if (!knownError || !isRetryableTransactionError(knownError))
          throw error;
        if (attempt === MAX_SERIALIZATION_RETRIES) {
          throw new ConflictException("抽取请求并发冲突，请重试");
        }
      }
    }

    throw new ConflictException("抽取请求并发冲突，请重试");
  }

  /**
   * 进度绑定当前池版本：换版后计数与保底从零开始，所以查询也只认 isCurrent 版本。
   * 尚未抽过的用户返回零进度而不是 404，客户端首屏无需区分「没抽过」和「池不存在」。
   */
  async getProgress(userId: string, poolId: string): Promise<DrawProgressDto> {
    const version = await this.prisma.poolVersion.findFirst({
      where: { poolId, isCurrent: true },
      select: { id: true },
    });
    if (!version) throw new NotFoundException("奖池版本不存在");

    const progress = await this.prisma.userPoolProgress.findUnique({
      where: {
        userId_poolVersionId: { userId, poolVersionId: version.id },
      },
      select: { collectedCount: true, pity: true },
    });

    return {
      poolId,
      poolVersionId: version.id,
      collectedCount: progress?.collectedCount ?? 0,
      pity: progress?.pity ?? 0,
    };
  }

  async listDraws(
    userId: string,
    requestedLimit = 20,
    cursor?: string,
  ): Promise<DrawHistoryPageDto> {
    const parsed = AssetLibraryPageQuery.safeParse({
      limit: requestedLimit,
      cursor,
    });
    if (!parsed.success) throw new BadRequestException("分页参数无效");
    const q = parsed.data;
    return accountRead(this.prisma, userId, async (tx) => {
      const anchor = q.cursor
        ? await tx.gachaDraw.findFirst({
            where: { id: q.cursor, userId },
            select: { id: true, createdAt: true },
          })
        : null;
      if (q.cursor && !anchor) throw new BadRequestException("分页游标无效");
      const rows = await tx.gachaDraw.findMany({
        where: {
          userId,
          ...(anchor
            ? {
                OR: [
                  { createdAt: { lt: anchor.createdAt } },
                  { createdAt: anchor.createdAt, id: { lt: anchor.id } },
                ],
              }
            : {}),
        },
        take: q.limit + 1,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { results: { orderBy: { position: "asc" } } },
      });
      const visible = rows.slice(0, q.limit);
      return {
        items: visible.map((row) => this.mapDraw(row)),
        nextCursor: rows.length > q.limit ? visible.at(-1)!.id : null,
      };
    });
  }

  private async replayAfterUniqueConflict(
    userId: string,
    dto: DrawDto,
    hash: string,
  ): Promise<DrawResponseDto | null> {
    const existing = await this.prisma.gachaDraw.findUnique({
      where: {
        userId_idempotencyKey: {
          userId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
      include: { results: { orderBy: { position: "asc" } } },
    });
    if (!existing) return null;
    if (existing.requestHash !== hash) {
      throw new ConflictException("幂等键已用于另一笔抽取请求");
    }
    return this.responseForPersisted(existing);
  }

  private async findIdempotent(
    tx: TransactionClient,
    userId: string,
    dto: DrawDto,
    hash: string,
  ): Promise<DrawResponseDto | null> {
    const existing = await tx.gachaDraw.findUnique({
      where: {
        userId_idempotencyKey: {
          userId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
      include: { results: { orderBy: { position: "asc" } } },
    });
    if (!existing) return null;
    if (existing.requestHash !== hash) {
      throw new ConflictException("幂等键已用于另一笔抽取请求");
    }
    return this.responseForPersisted(existing);
  }

  private async drawInTransaction(
    tx: TransactionClient,
    userId: string,
    dto: DrawDto,
    hash: string,
  ): Promise<DrawResponseDto> {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("用户不存在或已注销");
    }

    const firstExisting = await this.findIdempotent(tx, userId, dto, hash);
    if (firstExisting) return firstExisting;

    await tx.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    await tx.$queryRaw(
      Prisma.sql`SELECT "userId" FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`,
    );

    // 同一幂等键的并发请求会在钱包锁后串行；必须在锁内再次检查。
    const lockedExisting = await this.findIdempotent(tx, userId, dto, hash);
    if (lockedExisting) return lockedExisting;

    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "Pool" WHERE "id" = ${dto.poolId} FOR UPDATE`,
    );
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "PoolVersion" WHERE "id" = ${dto.poolVersionId} AND "poolId" = ${dto.poolId} FOR UPDATE`,
    );
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "PoolItem" WHERE "versionId" = ${dto.poolVersionId} ORDER BY "id" FOR UPDATE`,
    );

    const now = new Date();
    const pool = await tx.pool.findUnique({
      where: { id: dto.poolId },
      include: { merchant: true },
    });
    if (!pool) throw new NotFoundException("奖池不存在");
    if (
      !ACTIVE_POOL_STATUSES.has(pool.status) ||
      (pool.startsAt !== null && pool.startsAt > now) ||
      (pool.endsAt !== null && pool.endsAt <= now)
    ) {
      throw new ConflictException("奖池当前不可抽取");
    }

    const version = await tx.poolVersion.findUnique({
      where: { id: dto.poolVersionId },
      include: {
        items: {
          orderBy: { id: "asc" },
          include: { product: { include: productArtistsInclude } },
        },
      },
    });
    if (!version || version.poolId !== pool.id) {
      throw new NotFoundException("奖池版本不存在");
    }
    if (!version.isCurrent) {
      throw new ConflictException("奖池版本已更新，请刷新后重试");
    }
    const parsedPublication = PoolPublication.safeParse(version.publication);
    if (pool.sourceDraftId && !parsedPublication.success)
      throw new UnprocessableEntityException("奖池发布快照无效");
    const publication =
      pool.sourceDraftId && parsedPublication.success
        ? parsedPublication.data
        : null;
    if (publication) {
      if (
        (publication.startsAt && new Date(publication.startsAt) > now) ||
        (publication.endsAt && new Date(publication.endsAt) <= now)
      )
        throw new ConflictException("奖池当前不可抽取");
      pool.title = publication.title;
      pool.tier = publication.tier;
      pool.unitPriceAmount = publication.unitPriceAmount;
      pool.unitPriceCcy = publication.currency;
    }
    const drawMerchant = publication?.merchant ?? merchantView(pool.merchant);

    const configuredWeight = version.items.reduce(
      (sum, item) => sum + item.rate,
      0,
    );
    const invalidItem = version.items.some(
      (item) =>
        !Number.isFinite(item.rate) ||
        item.rate <= 0 ||
        item.rate > 1 ||
        !Number.isSafeInteger(item.totalStock) ||
        !Number.isSafeInteger(item.remainingStock) ||
        item.totalStock < 0 ||
        item.remainingStock < 0 ||
        item.remainingStock > item.totalStock,
    );
    const invalidDeliverable = version.items.some((item) =>
      publication
        ? !itemPublication(item)
        : !item.product ||
          item.product.managementStatus !== "legacy" ||
          item.product.title.trim().length === 0 ||
          item.product.deliveryType.trim().length === 0 ||
          !(
            (item.thumbUrl?.trim().length ?? 0) > 0 ||
            (item.product.coverUrl?.trim().length ?? 0) > 0
          ),
    );
    if (
      version.items.length === 0 ||
      invalidItem ||
      invalidDeliverable ||
      !Number.isFinite(configuredWeight) ||
      Math.abs(configuredWeight - 1) > 1e-9 ||
      (version.pityEvery !== null &&
        (!Number.isSafeInteger(version.pityEvery) || version.pityEvery <= 0))
    ) {
      throw new UnprocessableEntityException("奖池版本配置未通过发布校验");
    }

    if (pool.boundOnly) {
      const bond = await tx.bond.findFirst({
        where: {
          status: "active",
          OR: [{ userId }, { partnerUserId: userId }],
        },
      });
      if (!bond) throw new ForbiddenException("绑定情侣或闺蜜后才可抽取");
    }

    await tx.$queryRaw(
      Prisma.sql`SELECT "userId" FROM "Membership" WHERE "userId" = ${userId} FOR UPDATE`,
    );
    const membership = await tx.membership.findUnique({ where: { userId } });
    const membershipActive = Boolean(
      membership &&
      membership.tier !== "none" &&
      membership.expiresAt &&
      membership.expiresAt > now,
    );
    const membershipTier: MembershipTier = membershipActive
      ? membership!.tier
      : "none";

    let consumeDailyFree = false;
    if (pool.tier === "daily_free") {
      if (pool.unitPriceAmount !== 0 || pool.unitPriceCcy === "cny") {
        throw new UnprocessableEntityException("每日免费池价格配置无效");
      }
      if (dto.mode !== "single") {
        throw new BadRequestException("每日免费池仅支持单抽");
      }
      if (!membership || !membershipActive || membershipTier === "none") {
        throw new ForbiddenException("开通有效会员后可使用每日免费扭蛋");
      }
      const dateKey = shanghaiDateKey(now);
      const used = membership.dailyDate === dateKey ? membership.dailyUsed : 0;
      if (used >= membershipPlans[membershipTier].dailyFreeDraws) {
        throw new ConflictException("今日免费扭蛋次数已用完");
      }
      consumeDailyFree = true;
    } else if (
      !Number.isSafeInteger(pool.unitPriceAmount) ||
      pool.unitPriceAmount <= 0
    ) {
      throw new UnprocessableEntityException("付费奖池单价配置无效");
    }

    const items = version.items.map((item) => ({ ...item }));
    const inStock = items.filter((item) => item.remainingStock > 0);
    const quantity =
      dto.mode === "single" ? 1 : dto.mode === "five" ? 5 : inStock.length;
    const totalRemaining = items.reduce(
      (sum, item) => sum + item.remainingStock,
      0,
    );
    if (quantity <= 0 || totalRemaining <= 0) {
      throw new ConflictException("奖池已售罄");
    }
    if (dto.mode !== "box" && totalRemaining < quantity) {
      throw new ConflictException("库存不足，无法完成整笔抽取");
    }

    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    const cost = consumeDailyFree
      ? { diamonds: 0, tickets: 0 }
      : calculateDrawCost({
          mode: dto.mode,
          quantity,
          unitPriceAmount: pool.unitPriceAmount,
          currency: pool.unitPriceCcy,
          wallet,
          membershipTier,
        });
    if (wallet.diamonds < cost.diamonds || wallet.gachaTickets < cost.tickets) {
      throw new ForbiddenException("钱包余额不足");
    }

    const progress = await tx.userPoolProgress.upsert({
      where: {
        userId_poolVersionId: { userId, poolVersionId: version.id },
      },
      create: {
        userId,
        poolId: pool.id,
        poolVersionId: version.id,
      },
      update: {},
    });
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "UserPoolProgress" WHERE "id" = ${progress.id} FOR UPDATE`,
    );

    const ownedRows = await tx.owned.findMany({
      where: { userId, itemId: { in: items.map((item) => item.id) } },
    });
    const ownedCounts = new Map(
      ownedRows.map((owned) => [owned.itemId, owned.count]),
    );
    const seed = randomBytes(32);
    const rng = seededUnitRandom(seed);
    const probabilitySteps: ProbabilityStep[] = [];
    const selected: typeof items = [];
    let pity = progress.pity;

    if (dto.mode === "box") {
      for (const item of inStock) {
        selected.push(item);
        item.remainingStock -= 1;
        probabilitySteps.push({
          pityDue: false,
          position: selected.length - 1,
          items: [
            {
              itemId: item.id,
              probability: 1,
              remainingStock: item.remainingStock + 1,
              weight: item.rate,
            },
          ],
        });
      }
      // 抱盒已拿到全部在库奖品；只要其中含稀有款，下一次抽取不应沿用旧保底。
      pity = selected.some(
        (item) => item.rarity === "rare" || item.rarity === "hidden",
      )
        ? 0
        : pity + selected.length;
    } else {
      for (let position = 0; position < quantity; position += 1) {
        const pityDue = Boolean(
          version.pityEvery && pity + 1 >= version.pityEvery,
        );
        const step = probabilityStep(items, position, pityDue);
        probabilitySteps.push(step);
        const eligibleIds = new Set(step.items.map((item) => item.itemId));
        const picked = chooseWeighted(
          items.filter((item) => eligibleIds.has(item.id)),
          rng,
        );
        selected.push(picked);
        picked.remainingStock -= 1;
        pity =
          picked.rarity === "rare" || picked.rarity === "hidden" ? 0 : pity + 1;
      }
    }

    const decrements = new Map<string, number>();
    for (const item of selected) {
      decrements.set(item.id, (decrements.get(item.id) ?? 0) + 1);
    }
    for (const [itemId, decrement] of decrements) {
      const updated = await tx.poolItem.updateMany({
        where: { id: itemId, remainingStock: { gte: decrement } },
        data: { remainingStock: { decrement } },
      });
      if (updated.count !== 1) {
        throw new ConflictException("库存发生变化，请重试");
      }
    }

    const resultItems: DrawResultItemDto[] = [];
    let collectedCount = progress.collectedCount;
    for (const [position, item] of selected.entries()) {
      const previous = ownedCounts.get(item.id) ?? 0;
      const duplicate = previous > 0;
      ownedCounts.set(item.id, previous + 1);
      if (!duplicate) collectedCount += 1;
      await tx.owned.upsert({
        where: { userId_itemId: { userId, itemId: item.id } },
        create: { userId, itemId: item.id, count: 1 },
        update: { count: { increment: 1 }, acquiredAt: now },
      });
      resultItems.push({
        position,
        itemId: item.id,
        name: item.name,
        rarity: item.rarity,
        thumbUrl: item.thumbUrl ?? item.product?.coverUrl ?? "",
        duplicate,
      });
    }

    const nextWallet = await tx.wallet.update({
      where: { userId },
      data: {
        diamonds: { decrement: cost.diamonds },
        gachaTickets: { decrement: cost.tickets },
      },
    });
    const nextProgress = await tx.userPoolProgress.update({
      where: { id: progress.id },
      data: { collectedCount, pity },
    });
    await tx.pool.update({
      where: { id: pool.id },
      data: { soldCount: { increment: quantity } },
    });
    if (consumeDailyFree && membership) {
      const dateKey = shanghaiDateKey(now);
      const used = membership.dailyDate === dateKey ? membership.dailyUsed : 0;
      await tx.membership.update({
        where: { userId },
        data: { dailyDate: dateKey, dailyUsed: used + 1 },
      });
    }

    const probabilitySnapshot =
      probabilitySteps as unknown as Prisma.InputJsonValue;
    const probabilitySnapshotHash = sha256(JSON.stringify(probabilitySteps));
    const remainingStock = Object.fromEntries(
      items.map((item) => [item.id, item.remainingStock]),
    );
    const created = await tx.gachaDraw.create({
      data: {
        userId,
        poolId: pool.id,
        poolVersionId: version.id,
        mode: dto.mode,
        quantity,
        idempotencyKey: dto.idempotencyKey,
        requestHash: hash,
        chargedDiamonds: cost.diamonds,
        chargedTickets: cost.tickets,
        walletAfterDiamonds: nextWallet.diamonds,
        walletAfterTickets: nextWallet.gachaTickets,
        progressCollectedCount: nextProgress.collectedCount,
        progressPity: nextProgress.pity,
        remainingStockSnapshot:
          remainingStock as unknown as Prisma.InputJsonValue,
        probabilitySnapshot,
        probabilitySnapshotHash,
        seedDigest: sha256(seed),
        merchantSnapshot: drawMerchant ?? Prisma.DbNull,
        results: {
          create: resultItems.map((result) => ({
            position: result.position,
            itemId: result.itemId,
            nameSnapshot: result.name,
            artistsSnapshot:
              itemPublication(items.find((item) => item.id === result.itemId)!)
                ?.artists ??
              artistCredits(
                items.find((item) => item.id === result.itemId)?.product,
              ),
            raritySnapshot: result.rarity,
            thumbUrlSnapshot: result.thumbUrl,
            duplicate: result.duplicate,
          })),
        },
      },
      include: { results: { orderBy: { position: "asc" } } },
    });

    const selectedById = new Map(items.map((item) => [item.id, item]));
    for (const result of created.results) {
      const item = selectedById.get(result.itemId);
      if (!item?.product) continue;
      const publishedItem = itemPublication(item);
      await tx.entitlement.create({
        data: {
          userId,
          productId: item.product.id,
          artworkUploadId: publishedItem?.uploadId ?? null,
          sourceDrawResultId: result.id,
          artistsSnapshot: result.artistsSnapshot as Prisma.InputJsonValue,
          merchantSnapshot: drawMerchant ?? Prisma.DbNull,
          title: publishedItem?.title ?? item.product.title,
          deliveryType:
            publishedItem?.deliveryType ?? item.product.deliveryType,
          license: "personal_noncommercial",
          thumbUrl: result.thumbUrlSnapshot ?? item.product.coverUrl ?? "",
          traceId: `trc_${randomUUID()}`,
        },
      });
    }

    if (cost.diamonds > 0 || cost.tickets > 0) {
      await tx.ledgerEntry.create({
        data: {
          userId,
          kind: "gacha_draw_debit",
          title: `${pool.title} · ${dto.mode}`,
          diamonds: -cost.diamonds,
          tickets: -cost.tickets,
          balanceDiamonds: nextWallet.diamonds,
          balanceTickets: nextWallet.gachaTickets,
          referenceType: "gacha_draw",
          referenceId: created.id,
          idempotencyKey: dto.idempotencyKey,
        },
      });
    }

    return {
      draw: this.mapDraw(created),
      wallet: this.mapWallet(nextWallet),
      progress: {
        poolId: pool.id,
        poolVersionId: version.id,
        collectedCount: nextProgress.collectedCount,
        pity: nextProgress.pity,
      },
      remainingStock,
    };
  }

  private responseForPersisted(
    draw: PersistedDrawWithResults,
  ): DrawResponseDto {
    return {
      draw: this.mapDraw(draw),
      wallet: {
        userId: draw.userId,
        diamonds: draw.walletAfterDiamonds,
        gachaTickets: draw.walletAfterTickets,
        balanceCny: 0,
      },
      progress: {
        poolId: draw.poolId,
        poolVersionId: draw.poolVersionId,
        collectedCount: draw.progressCollectedCount,
        pity: draw.progressPity,
      },
      remainingStock: stockSnapshot(draw.remainingStockSnapshot),
    };
  }

  private mapWallet(wallet: WalletBalance & { userId: string }): DrawWalletDto {
    return {
      userId: wallet.userId,
      diamonds: wallet.diamonds,
      gachaTickets: wallet.gachaTickets,
      balanceCny: 0,
    };
  }

  private mapDraw(draw: PersistedDrawWithResults): DrawRecordDto {
    return {
      id: draw.id,
      merchant: CatalogMerchant.nullable().parse(draw.merchantSnapshot ?? null),
      poolId: draw.poolId,
      poolVersionId: draw.poolVersionId,
      userId: draw.userId,
      mode: draw.mode,
      quantity: draw.quantity,
      chargedDiamonds: draw.chargedDiamonds,
      chargedTickets: draw.chargedTickets,
      results: draw.results.map(
        (result): DrawResultItemDto => ({
          position: result.position,
          itemId: result.itemId,
          name: result.nameSnapshot,
          artists: ArtistCredit.array().parse(result.artistsSnapshot ?? []),
          rarity: result.raritySnapshot,
          thumbUrl: result.thumbUrlSnapshot ?? "",
          duplicate: result.duplicate,
        }),
      ),
      probabilitySnapshotHash: draw.probabilitySnapshotHash,
      seedDigest: draw.seedDigest,
      createdAt: draw.createdAt.toISOString(),
    };
  }
}
