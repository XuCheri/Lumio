import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  CreateWatermarkProduct,
  UpdateWatermarkProduct,
  AddWatermarkProductVersion,
  WatermarkProductView,
  WatermarkProductVersionView,
  type WatermarkProductQuery,
  type WatermarkProductSummary,
  type WatermarkProductVersionSummary,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { WatermarkReviewService } from "../watermark/watermark-review.service";

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const authorInclude = {
  draft: {
    include: {
      user: { select: { id: true, nickname: true, deletedAt: true } },
    },
  },
  _count: { select: { versions: true } },
  versions: {
    orderBy: { version: "desc" as const },
    take: 1,
    select: { id: true },
  },
} satisfies Prisma.WatermarkProductInclude;
const versionInclude = {
  review: {
    select: { sourceRevisionId: true, source: { select: { revision: true } } },
  },
} satisfies Prisma.WatermarkProductVersionInclude;
type Product = Prisma.WatermarkProductGetPayload<{
  include: typeof authorInclude;
}>;
type Version = Prisma.WatermarkProductVersionGetPayload<{
  include: typeof versionInclude;
}>;
const summary = (row: Product): WatermarkProductSummary => ({
  id: row.id,
  draftId: row.draftId,
  title: row.title,
  description: row.description,
  status: row.status as "draft" | "archived",
  revision: row.revision,
  author: {
    id: row.userId,
    nickname: row.draft.user.nickname,
    active: !row.draft.user.deletedAt,
  },
  versionCount: row._count.versions,
  latestVersionId: row.versions[0]!.id,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
const versionSummary = (row: Version): WatermarkProductVersionSummary => ({
  id: row.id,
  version: row.version,
  reviewId: row.reviewId,
  sourceRevisionId: row.review.sourceRevisionId,
  draftRevision: row.review.source.revision,
  title: row.title,
  description: row.description,
  createdAt: row.createdAt.toISOString(),
});

@Injectable()
export class WatermarkProductService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WatermarkReviewService)
    private readonly reviews: WatermarkReviewService,
  ) {}

  async list(query: WatermarkProductQuery) {
    const where: Prisma.WatermarkProductWhereInput = {
      ...(query.q?.trim()
        ? { title: { contains: query.q.trim(), mode: "insensitive" } }
        : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.draftId ? { draftId: query.draftId } : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.watermarkProduct.findMany({
            where,
            include: authorInclude,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(summary),
        total: await tx.watermarkProduct.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  private async record(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const row = await tx.watermarkProduct.findUnique({
      where: { id },
      include: authorInclude,
    });
    if (!row) throw new NotFoundException("流程商品不存在");
    return row;
  }
  private async detail(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<WatermarkProductView> {
    const row = await this.record(id, tx);
    const preparationIssues = [
      "尚未配置销售价格、购买授权规则及上架能力；当前仅供平台筹备",
    ];
    if (row.status === "archived")
      preparationIssues.unshift("商品已归档，不能加入新版本");
    if (row.draft.user.deletedAt)
      preparationIssues.unshift("作者账号已不可用，仅允许查看档案和归档");
    return WatermarkProductView.parse({
      ...summary(row),
      preparationIssues,
      versions: (
        await tx.watermarkProductVersion.findMany({
          where: { productId: id },
          orderBy: { version: "desc" },
          include: versionInclude,
        })
      ).map(versionSummary),
    });
  }
  get(id: string) {
    return this.prisma.$transaction((tx) => this.detail(id, tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
  async version(
    id: string,
    versionId: string,
  ): Promise<WatermarkProductVersionView> {
    const row = await this.prisma.watermarkProductVersion.findFirst({
      where: { id: versionId, productId: id },
      include: versionInclude,
    });
    if (!row) throw new NotFoundException("商品版本不存在");
    return WatermarkProductVersionView.parse({
      ...versionSummary(row),
      review: await this.reviews.get(row.reviewId),
    });
  }
  private async owner(tx: Prisma.TransactionClient, actorId: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "AdminAccount" WHERE id = ${actorId} AND role = 'owner' AND "disabledAt" IS NULL FOR SHARE`;
    if (!rows.length) throw new ForbiddenException("当前账号无维护权限");
  }
  private async author(
    tx: Prisma.TransactionClient,
    userId: string,
    allowInactive = false,
  ) {
    const rows = await tx.$queryRaw<
      { deletedAt: Date | null }[]
    >`SELECT "deletedAt" FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
    if (!rows.length || (!allowInactive && rows[0]!.deletedAt))
      throw new ConflictException("作者账号已不可用，仅允许归档");
  }
  private async review(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM "WatermarkReview" WHERE id = ${id}::uuid FOR SHARE`;
    const row = await tx.watermarkReview.findUnique({
      where: { id },
      include: { source: true },
    });
    if (!row) throw new NotFoundException("审核记录不存在");
    if (row.status !== "approved")
      throw new ConflictException("仅内容审核通过的固定版本可加入商品档案");
    return row;
  }
  private async replay(
    tx: Prisma.TransactionClient,
    productId: string,
    requestId: string,
    actorId: string,
    action: string,
    requestHash: string,
  ) {
    const receipt = await tx.watermarkProductReceipt.findUnique({
      where: { productId_requestId: { productId, requestId } },
    });
    if (!receipt) return null;
    if (
      receipt.actorId !== actorId ||
      receipt.action !== action ||
      receipt.requestHash !== requestHash
    )
      throw new ConflictException("请求编号已用于其他操作或内容");
    // Return the original write result, even after later edits; clients refresh GET
    // before treating this as the current editable revision.
    return WatermarkProductView.parse(receipt.result);
  }
  private async finish(
    tx: Prisma.TransactionClient,
    productId: string,
    requestId: string,
    actorId: string,
    action: string,
    requestHash: string,
    before: WatermarkProductSummary | null,
  ) {
    const result = await this.detail(productId, tx);
    await tx.watermarkProductReceipt.create({
      data: {
        productId,
        requestId,
        actorId,
        action,
        requestHash,
        result: json(result),
      },
    });
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: `watermark-product.${action}`,
        targetId: productId,
        details: json({
          requestId,
          before: before
            ? {
                title: before.title,
                description: before.description,
                status: before.status,
                revision: before.revision,
                latestVersionId: before.latestVersionId,
                versionCount: before.versionCount,
              }
            : null,
          after: {
            title: result.title,
            description: result.description,
            status: result.status,
            revision: result.revision,
            latestVersionId: result.latestVersionId,
            versionCount: result.versionCount,
          },
          source: {
            reviewId: result.versions[0]!.reviewId,
            sourceRevisionId: result.versions[0]!.sourceRevisionId,
            draftId: result.draftId,
            draftRevision: result.versions[0]!.draftRevision,
          },
        }),
      },
    });
    return result;
  }
  private async transact<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    try {
      return await this.prisma.$transaction(work, { timeout: 15000 });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("商品编号、来源或版本已被使用，请重新载入");
      throw error;
    }
  }
  async create(actorId: string, value: unknown) {
    const parsed = CreateWatermarkProduct.safeParse(value);
    if (!parsed.success) throw new BadRequestException("商品创建参数无效");
    const input = parsed.data,
      requestHash = hash(input);
    return this.transact(async (tx) => {
      await this.owner(tx, actorId);
      const source = await tx.watermarkReview.findUnique({
        where: { id: input.reviewId },
        include: { source: true },
      });
      if (!source) throw new NotFoundException("审核记录不存在");
      await this.author(tx, source.userId);
      await tx.$queryRaw`SELECT id FROM "WatermarkDraft" WHERE id = ${source.source.draftId} FOR UPDATE`;
      const replay = await this.replay(
        tx,
        input.id,
        input.id,
        actorId,
        "create",
        requestHash,
      );
      if (replay) return replay;
      if (
        await tx.watermarkProduct.findFirst({
          where: { OR: [{ id: input.id }, { draftId: source.source.draftId }] },
        })
      )
        throw new ConflictException("商品编号或该作者草稿已有商品档案");
      const review = await this.review(tx, input.reviewId);
      await tx.watermarkProduct.create({
        data: {
          id: input.id,
          userId: review.userId,
          draftId: review.source.draftId,
          title: review.source.title,
          description: review.description,
          versions: {
            create: {
              reviewId: review.id,
              sourceRevisionId: review.sourceRevisionId,
              version: 1,
              title: review.source.title,
              description: review.description,
            },
          },
        },
      });
      return this.finish(
        tx,
        input.id,
        input.id,
        actorId,
        "create",
        requestHash,
        null,
      );
    });
  }
  private async lockProduct(
    tx: Prisma.TransactionClient,
    actorId: string,
    id: string,
    allowInactive: boolean,
  ) {
    await this.owner(tx, actorId);
    const initial = await this.record(id, tx);
    await this.author(tx, initial.userId, allowInactive);
    await tx.$queryRaw`SELECT id FROM "WatermarkDraft" WHERE id = ${initial.draftId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "WatermarkProduct" WHERE id = ${id}::uuid FOR UPDATE`;
    return this.record(id, tx);
  }
  async update(actorId: string, id: string, value: unknown) {
    const parsed = UpdateWatermarkProduct.safeParse(value);
    if (!parsed.success) throw new BadRequestException("商品资料参数无效");
    const input = parsed.data,
      requestHash = hash({ id, ...input });
    return this.transact(async (tx) => {
      const row = await this.lockProduct(
        tx,
        actorId,
        id,
        input.status === "archived",
      );
      if (
        row.draft.user.deletedAt &&
        (input.title !== row.title || input.description !== row.description)
      )
        throw new ConflictException("作者账号已不可用，仅允许归档现有资料");
      const replay = await this.replay(
        tx,
        id,
        input.requestId,
        actorId,
        "update",
        requestHash,
      );
      if (replay) return replay;
      if (row.revision !== input.revision)
        throw new ConflictException("商品资料已变化，请重新载入");
      await tx.watermarkProduct.update({
        where: { id },
        data: {
          title: input.title,
          description: input.description,
          status: input.status,
          revision: { increment: 1 },
        },
      });
      return this.finish(
        tx,
        id,
        input.requestId,
        actorId,
        "update",
        requestHash,
        summary(row),
      );
    });
  }
  async addVersion(actorId: string, id: string, value: unknown) {
    const parsed = AddWatermarkProductVersion.safeParse(value);
    if (!parsed.success) throw new BadRequestException("商品版本参数无效");
    const input = parsed.data,
      requestHash = hash({ id, ...input });
    return this.transact(async (tx) => {
      const row = await this.lockProduct(tx, actorId, id, false);
      const replay = await this.replay(
        tx,
        id,
        input.requestId,
        actorId,
        "add-version",
        requestHash,
      );
      if (replay) return replay;
      if (row.revision !== input.revision)
        throw new ConflictException("商品资料已变化，请重新载入");
      if (row.status !== "draft")
        throw new ConflictException("请先恢复商品筹备再加入版本");
      if (row._count.versions >= 1000)
        throw new UnprocessableEntityException(
          "每个商品最多保留 1000 个版本，请联系平台处理",
        );
      const review = await this.review(tx, input.reviewId);
      if (review.userId !== row.userId || review.source.draftId !== row.draftId)
        throw new ConflictException("新版本必须来自同一作者的同一草稿");
      const latest = await tx.watermarkProductVersion.findFirst({
        where: { productId: id },
        orderBy: { version: "desc" },
        include: versionInclude,
      });
      if (latest && review.source.revision <= latest.review.source.revision)
        throw new ConflictException("只能加入更新的草稿审核版本，不能回退来源");
      if (
        await tx.watermarkProductVersion.findUnique({
          where: { reviewId: review.id },
        })
      )
        throw new ConflictException("该审核来源已经加入商品版本");
      await tx.watermarkProductVersion.create({
        data: {
          productId: id,
          reviewId: review.id,
          sourceRevisionId: review.sourceRevisionId,
          userId: review.userId,
          version: row._count.versions + 1,
          title: review.source.title,
          description: review.description,
        },
      });
      await tx.watermarkProduct.update({
        where: { id },
        data: { revision: { increment: 1 } },
      });
      return this.finish(
        tx,
        id,
        input.requestId,
        actorId,
        "add-version",
        requestHash,
        summary(row),
      );
    });
  }
}
