import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  DecideWatermarkReview,
  SubmitWatermarkReview,
  WithdrawWatermarkReview,
  WatermarkRecipe,
  WatermarkReviewSummary,
  WatermarkReviewView,
  watermarkAssetRefs,
  WATERMARK_ASSET_MAX_BYTES,
  type WatermarkReviewQuery,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const include = {
  source: {
    include: {
      draft: {
        include: {
          user: { select: { id: true, nickname: true, deletedAt: true } },
        },
      },
    },
  },
} satisfies Prisma.WatermarkReviewInclude;
type Review = Prisma.WatermarkReviewGetPayload<{ include: typeof include }>;
const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const summary = (row: Review): WatermarkReviewSummary =>
  WatermarkReviewSummary.parse({
    id: row.id,
    sourceRevisionId: row.sourceRevisionId,
    draftId: row.source.draftId,
    draftRevision: row.source.revision,
    title: row.source.title,
    description: row.description,
    status: row.status,
    revision: row.revision,
    reason: row.reason,
    author: {
      id: row.userId,
      nickname: row.source.draft.user.nickname,
      active: !row.source.draft.user.deletedAt,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  });

@Injectable()
export class WatermarkReviewService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}

  private async lockUser(
    tx: Prisma.TransactionClient,
    id: string,
    reviewing = false,
  ) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "User" WHERE id = ${id} AND "deletedAt" IS NULL FOR NO KEY UPDATE`;
    if (!rows.length)
      throw reviewing
        ? new ConflictException("作者账号已不可用，不能继续审核")
        : new UnauthorizedException("作者账号已不可用");
  }
  private async record(
    id: string,
    userId?: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const row = await tx.watermarkReview.findFirst({
      where: { id, ...(userId ? { userId } : {}) },
      include,
    });
    if (!row) throw new NotFoundException("审核记录不存在");
    return row;
  }
  async list(query: WatermarkReviewQuery, userId?: string) {
    const where: Prisma.WatermarkReviewWhereInput = {
      ...(userId ? { userId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.q?.trim() || query.draftId
        ? {
            source: {
              ...(query.draftId ? { draftId: query.draftId } : {}),
              ...(query.q?.trim()
                ? {
                    title: {
                      contains: query.q.trim(),
                      mode: "insensitive" as const,
                    },
                  }
                : {}),
            },
          }
        : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.watermarkReview.findMany({
            where,
            include,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(summary),
        total: await tx.watermarkReview.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async get(id: string, userId?: string): Promise<WatermarkReviewView> {
    const row = await this.record(id, userId);
    if (row.source.draft.user.deletedAt)
      throw new NotFoundException("作者账号已不可用");
    return WatermarkReviewView.parse({
      ...summary(row),
      recipe: row.source.recipe,
    });
  }
  /** Only images referenced by this submitted revision become available to reviewers. */
  async readMaterial(id: string, materialId: string, userId?: string) {
    const row = await this.record(id, userId);
    if (row.source.draft.user.deletedAt)
      throw new NotFoundException("作者账号已不可用");
    const material = await this.prisma.watermarkDraftMaterial.findUnique({
      where: {
        revisionId_materialId: { revisionId: row.sourceRevisionId, materialId },
      },
      include: { material: true },
    });
    if (
      !material ||
      material.userId !== row.userId ||
      material.material.status !== "ready"
    )
      throw new NotFoundException("此审核版本未引用该素材");
    return this.readPrivate(material.material);
  }
  private async readPrivate(material: {
    objectKey: string;
    bytes: number;
    sha256: string;
  }) {
    await this.storage.assertPrivateBucket();
    await this.storage.assertAnonymousDenied(material.objectKey);
    return this.storage.readPrivate(
      material.objectKey,
      material.bytes,
      material.sha256,
      WATERMARK_ASSET_MAX_BYTES,
    );
  }
  private async checkMaterials(source: {
    userId: string;
    recipe: Prisma.JsonValue;
  }) {
    const recipe = WatermarkRecipe.parse(source.recipe);
    const ids = watermarkAssetRefs(recipe).map((ref) => ref.slice(9));
    const materials = await this.prisma.watermarkMaterial.findMany({
      where: { id: { in: ids }, userId: source.userId, status: "ready" },
    });
    if (materials.length !== ids.length)
      throw new BadRequestException("提交版本存在未完成或不属于作者的素材");
    for (const material of materials) await this.readPrivate(material);
  }
  async submit(userId: string, value: unknown) {
    const input = SubmitWatermarkReview.safeParse(value);
    if (!input.success)
      throw new BadRequestException(
        input.error.issues[0]?.message ?? "提交内容无效",
      );
    const data = input.data,
      requestHash = hash(data);
    // Replay must not become a new submission if the draft has subsequently changed.
    const existing = await this.prisma.watermarkReview.findUnique({
      where: { id: data.id },
      include,
    });
    if (existing) {
      if (existing.userId !== userId)
        throw new NotFoundException("审核记录不存在");
      if (existing.requestHash !== requestHash)
        throw new ConflictException("提交编号已用于其他内容");
      return summary(existing);
    }
    const source = await this.prisma.watermarkDraftRevision.findFirst({
      where: { draftId: data.draftId, revision: data.draftRevision, userId },
    });
    if (!source) throw new NotFoundException("已保存的流程版本不存在");
    await this.checkMaterials(source); // Storage I/O never holds a database lock.
    return this.prisma.$transaction(
      async (tx) => {
        await this.lockUser(tx, userId);
        const replay = await tx.watermarkReview.findUnique({
          where: { id: data.id },
          include,
        });
        if (replay) {
          if (replay.userId !== userId)
            throw new NotFoundException("审核记录不存在");
          if (replay.requestHash !== requestHash)
            throw new ConflictException("提交编号已用于其他内容");
          return summary(replay);
        }
        const draft = await tx.watermarkDraft.findFirst({
          where: { id: data.draftId, userId },
        });
        if (!draft || draft.status !== "draft")
          throw new BadRequestException("请先恢复并保存流程草稿");
        if (draft.revision !== data.draftRevision)
          throw new ConflictException(
            "草稿已更新，请重新打开提交页面确认最新版本",
          );
        if (
          await tx.watermarkReview.findUnique({
            where: { sourceRevisionId: source.id },
          })
        )
          throw new ConflictException(
            "这一版本已经提交，请查看审核记录；修改后保存为新版本再提交",
          );
        if (
          await tx.watermarkReview.count({
            where: {
              userId,
              status: "pending",
              source: { draftId: data.draftId },
            },
          })
        )
          throw new ConflictException(
            "这个流程已有待审核版本，请先撤回或等待审核结果",
          );
        if (
          (await tx.watermarkReview.count({
            where: { userId, status: "pending" },
          })) >= 20
        )
          throw new HttpException("当前最多可有 20 条待审核流程", 422);
        const row = await tx.watermarkReview.create({
          data: {
            id: data.id,
            userId,
            sourceRevisionId: source.id,
            description: data.description,
            requestHash,
          },
          include,
        });
        await tx.adminAuditLog.create({
          data: {
            action: "watermark-review.submit",
            targetId: row.id,
            details: json({
              userId,
              sourceRevisionId: source.id,
              draftId: source.draftId,
              draftRevision: source.revision,
              recipeHash: hash(source.recipe),
            }),
          },
        });
        return summary(row);
      },
      { timeout: 15000 },
    );
  }
  async withdraw(userId: string, id: string, value: unknown) {
    const parsed = WithdrawWatermarkReview.safeParse(value);
    if (!parsed.success) throw new BadRequestException("撤回请求无效");
    return this.transition(id, userId, null, {
      ...parsed.data,
      outcome: "withdrawn",
      reason: "",
    });
  }
  async decide(actorId: string, id: string, value: unknown) {
    const parsed = DecideWatermarkReview.safeParse(value);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? "审核结果无效",
      );
    const row = await this.record(id);
    // A successful retry should still succeed even if a storage service is now temporarily unavailable.
    if (parsed.data.outcome === "approved" && row.status === "pending")
      await this.checkMaterials(row.source);
    return this.transition(id, row.userId, actorId, parsed.data);
  }
  private async transition(
    id: string,
    userId: string,
    actorId: string | null,
    input: {
      requestId: string;
      revision: number;
      outcome: "approved" | "rejected" | "withdrawn";
      reason: string;
    },
  ) {
    const requestHash = hash({ id, userId, actorId, ...input });
    return this.prisma.$transaction(
      async (tx) => {
        if (actorId) {
          const rows = await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM "AdminAccount" WHERE id = ${actorId} AND role = 'owner' AND "disabledAt" IS NULL FOR SHARE`;
          if (!rows.length) throw new ForbiddenException("当前账号无审核权限");
        }
        await this.lockUser(tx, userId, Boolean(actorId));
        await tx.$queryRaw`SELECT id FROM "WatermarkReview" WHERE id = ${id}::uuid FOR UPDATE`;
        const row = await this.record(id, userId, tx);
        if (row.lastRequestId === input.requestId) {
          if (row.lastRequestHash !== requestHash)
            throw new ConflictException("操作编号已用于其他内容或账号");
          return summary(row);
        }
        if (row.revision !== input.revision || row.status !== "pending")
          throw new ConflictException("审核状态已变化，请刷新后查看结果");
        const updated = await tx.watermarkReview.update({
          where: { id },
          data: {
            status: input.outcome,
            reason: input.reason,
            revision: { increment: 1 },
            lastRequestId: input.requestId,
            lastRequestHash: requestHash,
            decidedAt: new Date(),
          },
          include,
        });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: `watermark-review.${input.outcome}`,
            targetId: id,
            details: json({
              userId,
              sourceRevisionId: row.sourceRevisionId,
              before: summary(row),
              after: summary(updated),
              requestId: input.requestId,
            }),
          },
        });
        return summary(updated);
      },
      { timeout: 15000 },
    );
  }
}
