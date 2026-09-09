import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type PoolDraft } from "@prisma/client";
import {
  CreatePoolDraftInput,
  PoolDraftConfig,
  UpdatePoolDraftInput,
  type PoolDraftSummary,
  type PoolDraftView,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import type { PoolDraftQueryDto } from "./pool-draft.dto";

const conflict = () =>
  new ConflictException("奖池草稿已被修改，请重新载入后再保存");
function summary(record: PoolDraft): PoolDraftSummary {
  return {
    id: record.id,
    title: record.title,
    status: record.archived ? "archived" : "draft",
    revision: record.revision,
    itemCount: PoolDraftConfig.parse(record.config).items.length,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class PoolDraftService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(query: PoolDraftQueryDto) {
    const where: Prisma.PoolDraftWhereInput = {
      ...(query.q ? { title: { contains: query.q, mode: "insensitive" } } : {}),
      ...(query.status ? { archived: query.status === "archived" } : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.poolDraft.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(summary),
        total: await tx.poolDraft.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(id: string, tx?: Prisma.TransactionClient): Promise<PoolDraftView> {
    if (tx) return this.detail(await this.record(id, tx), tx);
    return this.prisma.$transaction(
      async (tx) => this.detail(await this.record(id, tx), tx),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async record(id: string, tx: Prisma.TransactionClient) {
    const record = await tx.poolDraft.findUnique({ where: { id } });
    if (!record) throw new NotFoundException("奖池草稿不存在");
    return record;
  }

  private async assertOwner(tx: Prisma.TransactionClient, actorId: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "AdminAccount" WHERE id = ${actorId} AND role = 'owner' AND "disabledAt" IS NULL FOR SHARE`;
    if (!rows.length) throw new ForbiddenException("当前账号无维护权限");
  }

  private async detail(
    record: PoolDraft,
    tx: Prisma.TransactionClient,
  ): Promise<PoolDraftView> {
    const config = PoolDraftConfig.parse(record.config);
    const pool = await tx.pool.findUnique({
      where: { sourceDraftId: record.id },
      include: {
        versions: {
          where: { isCurrent: true },
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    });
    const version = pool?.versions[0];
    const merchant = config.merchantId
      ? await tx.merchant.findUnique({
          where: { id: config.merchantId },
          include: {
            artists: {
              where: { status: "linked" },
              select: { artistId: true },
            },
          },
        })
      : null;
    const products = await tx.product.findMany({
      where: { id: { in: config.items.map((item) => item.productId) } },
      include: {
        artists: { orderBy: { position: "asc" }, include: { artist: true } },
        currentUpload: { include: { files: { select: { kind: true } } } },
      },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    const linked = new Set(merchant?.artists.map((a) => a.artistId) ?? []);
    const preparationIssues: string[] = [];
    if (!merchant || merchant.status !== "active")
      preparationIssues.push("请选择有效的商家资料");
    if (!config.items.length) preparationIssues.push("请加入至少一件作品");
    if (config.items.reduce((sum, item) => sum + item.weightBps, 0) !== 10000)
      preparationIssues.push("初始权重合计须为 10000（100%）");
    if (
      config.unitPriceAmount === null ||
      (config.tier === "daily_free"
        ? config.unitPriceAmount !== 0
        : config.unitPriceAmount <= 0)
    )
      preparationIssues.push(
        config.tier === "daily_free"
          ? "每日免费池单价须填写 0"
          : "请填写大于 0 的单抽价格",
      );
    if (config.endsAt && Date.parse(config.endsAt) <= Date.now())
      preparationIssues.push("结束时间已经过去，请调整排期");
    if (
      config.pityEvery &&
      !config.items.some((item) => item.rarity !== "normal")
    )
      preparationIssues.push("配置保底时须加入稀有或隐藏款");
    for (const item of config.items) {
      const product = byId.get(item.productId);
      const label = product?.title ?? item.productId;
      if (!product) {
        preparationIssues.push(`作品 ${label} 已不存在，请重新选择`);
        continue;
      }
      if (
        product.managementStatus !== "draft" ||
        product.deliveryType !== "image"
      )
        preparationIssues.push(`作品 ${label} 须为可用的图片草稿`);
      if (
        !product.currentUpload ||
        product.currentUpload.status !== "ready" ||
        !["original_master", "preview"].every((kind) =>
          product.currentUpload?.files.some((v) => v.kind === kind),
        )
      )
        preparationIssues.push(`作品 ${label} 尚未完成母版及预览上传`);
      if (!product.artists.length)
        preparationIssues.push(`作品 ${label} 尚未维护画师署名`);
      for (const { artist } of product.artists) {
        if (artist.status !== "active")
          preparationIssues.push(
            `作品 ${label} 的画师 ${artist.displayName} 已归档`,
          );
        if (merchant && !linked.has(artist.id))
          preparationIssues.push(
            `画师 ${artist.displayName} 尚未关联商家 ${merchant.displayName}`,
          );
      }
    }
    return {
      ...summary(record),
      publication:
        pool && version
          ? {
              poolId: pool.id,
              revision: pool.releaseRevision,
              status: pool.status === "ended" ? "ended" : "live",
              startsAt: pool.startsAt?.toISOString() ?? null,
              endsAt: pool.endsAt?.toISOString() ?? null,
              versionId: version.id,
              version: version.version,
              draftRevision: version.draftRevision!,
              publishedAt: version.publishedAt.toISOString(),
            }
          : null,
      config,
      merchantName: merchant?.displayName ?? null,
      artworks: config.items.flatMap(({ productId }) => {
        const p = byId.get(productId);
        return p
          ? [
              {
                id: p.id,
                title: p.title,
                artistNames: p.artists.map(({ artist }) => artist.displayName),
              },
            ]
          : [];
      }),
      preparationIssues: [...new Set(preparationIssues)],
    };
  }

  async create(input: CreatePoolDraftInput, actorId: string) {
    const parsed = CreatePoolDraftInput.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException(parsed.error.issues.map((i) => i.message));
    const data = parsed.data;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertOwner(tx, actorId);
        const record = await tx.poolDraft.create({ data });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: "pool-draft.create",
            targetId: record.id,
            details: {
              after: {
                title: record.title,
                config: data.config,
                revision: record.revision,
                status: "draft",
              },
            },
          },
        });
        return this.detail(record, tx);
      });
    } catch (error) {
      if (
        !(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
      )
        throw error;
      const record = await this.get(data.id);
      if (
        record.revision !== 1 ||
        record.status !== "draft" ||
        record.title !== data.title ||
        JSON.stringify(record.config) !== JSON.stringify(data.config)
      )
        throw conflict();
      return record;
    }
  }

  async update(id: string, input: UpdatePoolDraftInput, actorId: string) {
    const parsed = UpdatePoolDraftInput.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException(parsed.error.issues.map((i) => i.message));
    const data = parsed.data;
    return this.prisma.$transaction(async (tx) => {
      await this.assertOwner(tx, actorId);
      await tx.$queryRaw`SELECT id FROM "PoolDraft" WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await this.record(id, tx);
      const same =
        before.title === data.title &&
        before.archived === (data.status === "archived") &&
        JSON.stringify(PoolDraftConfig.parse(before.config)) ===
          JSON.stringify(data.config);
      if (before.revision !== data.revision) {
        if (same && before.revision === data.revision + 1)
          return this.detail(before, tx);
        throw conflict();
      }
      if (same) return this.detail(before, tx);
      const after = await tx.poolDraft.update({
        where: { id },
        data: {
          title: data.title,
          config: data.config,
          archived: data.status === "archived",
          revision: { increment: 1 },
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "pool-draft.update",
          targetId: id,
          details: {
            before: {
              title: before.title,
              config: before.config,
              revision: before.revision,
              status: before.archived ? "archived" : "draft",
            },
            after: {
              title: after.title,
              config: after.config,
              revision: after.revision,
              status: data.status,
            },
          },
        },
      });
      return this.detail(after, tx);
    });
  }
}
