import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  OwnWatermarkProductPage,
  OwnWatermarkProductQuery,
  OwnWatermarkProductView,
  OwnWatermarkProductVersionPage,
  OwnWatermarkProductVersionQuery,
  OwnWatermarkProductVersionView,
  WatermarkRecipe,
  type OwnWatermarkProductSummary,
  type WatermarkProductVersionSummary,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";

const versionInclude = {
  review: { select: { status: true, source: { select: { revision: true } } } },
} satisfies Prisma.WatermarkProductVersionInclude;
const productInclude = {
  draft: {
    select: { user: { select: { id: true, nickname: true, deletedAt: true } } },
  },
  _count: { select: { versions: true } },
  versions: {
    orderBy: { version: "desc" as const },
    take: 20,
    include: versionInclude,
  },
} satisfies Prisma.WatermarkProductInclude;
type Product = Prisma.WatermarkProductGetPayload<{
  include: typeof productInclude;
}>;
type Version = Prisma.WatermarkProductVersionGetPayload<{
  include: typeof versionInclude;
}>;
const availability = (status: string, approved = true) => ({
  canRender: status === "draft" && approved,
  unavailableReason:
    status !== "draft"
      ? "商品已归档，请联系平台恢复后再试运行"
      : !approved
        ? "该固定版本尚未通过审核"
        : null,
});
const versionSummary = (row: Version): WatermarkProductVersionSummary => ({
  id: row.id,
  version: row.version,
  reviewId: row.reviewId,
  sourceRevisionId: row.sourceRevisionId,
  draftRevision: row.review.source.revision,
  title: row.title,
  description: row.description,
  createdAt: row.createdAt.toISOString(),
});
const summary = (row: Product): OwnWatermarkProductSummary => ({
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
  ...availability(row.status, row.versions[0]?.review.status === "approved"),
});

@Injectable()
export class OwnWatermarkProductService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  private async owned<T>(
    userId: string,
    read: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<
        { deletedAt: Date | null }[]
      >`SELECT "deletedAt" FROM "User" WHERE id=${userId} FOR NO KEY UPDATE`;
      if (!users.length || users[0]!.deletedAt)
        throw new UnauthorizedException("用户账号已不可用");
      return read(tx);
    });
  }
  private async record(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    const row = await tx.watermarkProduct.findFirst({
      where: { id, userId },
      include: productInclude,
    });
    if (!row) throw new NotFoundException("自己的流程商品不存在");
    return row;
  }
  async list(userId: string, value: unknown) {
    const parsed = OwnWatermarkProductQuery.safeParse(value);
    if (!parsed.success) throw new BadRequestException("商品查询无效");
    const q = parsed.data;
    return this.owned(userId, async (tx) => {
      const where = {
        userId,
        ...(q.status ? { status: q.status } : {}),
        ...(q.q?.trim()
          ? { title: { contains: q.q.trim(), mode: "insensitive" as const } }
          : {}),
      };
      return OwnWatermarkProductPage.parse({
        items: (
          await tx.watermarkProduct.findMany({
            where,
            include: {
              ...productInclude,
              versions: { ...productInclude.versions, take: 1 },
            },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          })
        ).map(summary),
        total: await tx.watermarkProduct.count({ where }),
        page: q.page,
        pageSize: q.pageSize,
      });
    });
  }
  get(userId: string, id: string) {
    return this.owned(userId, async (tx) => {
      const row = await this.record(tx, userId, id);
      return OwnWatermarkProductView.parse({
        ...summary(row),
        versions: row.versions.map(versionSummary),
      });
    });
  }
  versions(userId: string, id: string, value: unknown) {
    const parsed = OwnWatermarkProductVersionQuery.safeParse(value);
    if (!parsed.success) throw new BadRequestException("版本查询无效");
    const q = parsed.data;
    return this.owned(userId, async (tx) => {
      const row = await this.record(tx, userId, id);
      return OwnWatermarkProductVersionPage.parse({
        items: (
          await tx.watermarkProductVersion.findMany({
            where: { productId: id },
            include: versionInclude,
            orderBy: { version: "desc" },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          })
        ).map(versionSummary),
        total: row._count.versions,
        page: q.page,
        pageSize: q.pageSize,
      });
    });
  }
  version(userId: string, id: string, versionId: string) {
    return this.owned(userId, async (tx) => {
      const product = await this.record(tx, userId, id);
      const row = await tx.watermarkProductVersion.findFirst({
        where: { id: versionId, productId: id, userId },
        include: { review: { include: { source: true } } },
      });
      if (!row) throw new NotFoundException("自己的商品版本不存在");
      const recipe = WatermarkRecipe.parse(row.review.source.recipe);
      return OwnWatermarkProductVersionView.parse({
        ...versionSummary(row),
        productId: product.id,
        draftId: product.draftId,
        productStatus: product.status,
        ...availability(product.status, row.review.status === "approved"),
        slots: recipe.slots
          .filter((s) => s.kind !== "baseImage")
          .map((s) => ({
            id: s.id,
            kind: s.kind,
            label: s.label,
            required: s.required,
            hasDefault: !!s.default,
            defaultValue: s.kind === "logoImage" ? null : (s.default ?? null),
          })),
      });
    });
  }
}
