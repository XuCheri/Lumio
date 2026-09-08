import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  CreateArtworkInput,
  UpdateArtworkInput,
  type ArtworkView,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { artistCredits, productArtistsInclude } from "../catalog/attribution";
import type { ArtworkQueryDto } from "./artwork.dto";

const include = {
  ...productArtistsInclude,
  variants: { where: { artworkUploadId: null }, select: { id: true }, take: 1 },
  _count: { select: { poolItems: true, entitlements: true, variants: true } },
} satisfies Prisma.ProductInclude;
type Record = Prisma.ProductGetPayload<{ include: typeof include }>;
const conflict = () =>
  new ConflictException("作品已被其他操作修改，请重新载入后再保存");
function view(record: Record): ArtworkView {
  const blockedReason =
    record.managementStatus === "legacy"
      ? "历史作品保留原数据，请通过后续版本管理调整"
      : record._count.poolItems || record._count.entitlements
        ? "作品已被奖池或权益引用，不能直接编辑或归档"
        : record.variants.length
          ? "作品已关联文件，需通过文件版本管理调整"
          : null;
  return {
    id: record.id,
    title: record.title,
    category: record.category,
    deliveryType: record.deliveryType,
    adminNotes: record.adminNotes,
    status: record.managementStatus,
    revision: record.managementRevision,
    artists: artistCredits(record),
    attributionRevision: record.attributionRevision,
    fileCount: record._count.variants,
    poolItemCount: record._count.poolItems,
    entitlementCount: record._count.entitlements,
    editable: !blockedReason,
    blockedReason,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class ArtworkService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async list(query: ArtworkQueryDto) {
    const where: Prisma.ProductWhereInput = {
      ...(query.q ? { title: { contains: query.q, mode: "insensitive" } } : {}),
      ...(query.status ? { managementStatus: query.status } : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.product.findMany({
            where,
            include,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(view),
        total: await tx.product.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async get(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const record = await tx.product.findUnique({ where: { id }, include });
    if (!record) throw new NotFoundException("作品不存在");
    return view(record);
  }
  async create(input: CreateArtworkInput, actorId: string) {
    const parsed = CreateArtworkInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("作品资料不合法");
    const data = parsed.data;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const record = await tx.product.create({
          data: { ...data, deliveryType: "image", managementStatus: "draft" },
          include,
        });
        const after = view(record);
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: "artwork.create",
            targetId: record.id,
            details: { after },
          },
        });
        return after;
      });
    } catch (error) {
      if (
        !(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
      )
        throw error;
      const existing = await this.get(data.id);
      if (
        existing.revision !== 1 ||
        existing.status !== "draft" ||
        !this.sameFields(existing, data)
      )
        throw conflict();
      return existing;
    }
  }
  async update(id: string, input: UpdateArtworkInput, actorId: string) {
    const parsed = UpdateArtworkInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("作品资料或版本不合法");
    const data = parsed.data;
    return this.prisma.$transaction(async (tx) => {
      // FOR UPDATE also serializes new foreign-key references with this edit.
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE`;
      const before = await this.get(id, tx);
      const same =
        this.sameFields(before, data) && before.status === data.status;
      if (before.revision !== data.revision) {
        if (same && before.revision === data.revision + 1) return before;
        throw conflict();
      }
      if (!before.editable) throw new ConflictException(before.blockedReason!);
      if (same) return before;
      const after = view(
        await tx.product.update({
          where: { id },
          data: {
            title: data.title,
            category: data.category,
            adminNotes: data.adminNotes,
            managementStatus: data.status,
            managementRevision: { increment: 1 },
          },
          include,
        }),
      );
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "artwork.update",
          targetId: id,
          details: { before, after },
        },
      });
      return after;
    });
  }
  private sameFields(
    record: ArtworkView,
    fields: CreateArtworkInput | UpdateArtworkInput,
  ) {
    return (
      record.title === fields.title &&
      record.category === fields.category &&
      record.adminNotes === fields.adminNotes
    );
  }
}
