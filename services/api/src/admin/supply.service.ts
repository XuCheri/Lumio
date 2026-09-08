import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type Artist, type Merchant } from "@prisma/client";
import type {
  CreateArtistInput,
  CreateMerchantInput,
  UpdateArtistInput,
  UpdateMerchantInput,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import type { SupplyQueryDto } from "./supply.dto";

type Kind = "merchant" | "artist";
type Record = Artist | Merchant;
const view = (record: Record) => ({
  ...record,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
});
const conflict = () =>
  new ConflictException("资料已被其他操作修改，请重新载入后再保存");

@Injectable()
export class SupplyService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(kind: Kind, query: SupplyQueryDto) {
    const where = {
      ...(query.q
        ? { displayName: { contains: query.q, mode: "insensitive" } }
        : {}),
      ...(query.status ? { status: query.status } : {}),
    } satisfies Prisma.ArtistWhereInput & Prisma.MerchantWhereInput;
    const options = {
      where,
      orderBy: [{ createdAt: "desc" as const }, { id: "asc" as const }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    };
    return this.prisma.$transaction(
      async (tx) => {
        const items =
          kind === "merchant"
            ? await tx.merchant.findMany(options)
            : await tx.artist.findMany(options);
        const total =
          kind === "merchant"
            ? await tx.merchant.count({ where })
            : await tx.artist.count({ where });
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

  async get(kind: Kind, id: string) {
    return view(await this.find(this.prisma, kind, id));
  }

  private async find(tx: Prisma.TransactionClient, kind: Kind, id: string) {
    const record =
      kind === "merchant"
        ? await tx.merchant.findUnique({ where: { id } })
        : await tx.artist.findUnique({ where: { id } });
    if (!record) throw new NotFoundException("资料不存在");
    return record;
  }

  async create(
    kind: Kind,
    input: CreateArtistInput | CreateMerchantInput,
    actorId: string,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const record =
          kind === "merchant"
            ? await tx.merchant.create({ data: input as CreateMerchantInput })
            : await tx.artist.create({ data: input });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            targetId: record.id,
            action: `${kind}.create`,
            details: { after: view(record) },
          },
        });
        return view(record);
      });
    } catch (error) {
      if (
        !(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
      )
        throw error;
      const record = await this.find(this.prisma, kind, input.id);
      const same =
        record.revision === 1 &&
        record.displayName === input.displayName &&
        record.bio === input.bio &&
        record.status === input.status &&
        (kind === "artist" ||
          (record as Merchant).kind === (input as CreateMerchantInput).kind);
      if (!same) throw conflict();
      return view(record);
    }
  }

  async update(
    kind: Kind,
    id: string,
    input: UpdateArtistInput | UpdateMerchantInput,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, kind, id);
      if (before.revision !== input.revision) throw conflict();
      const { revision, ...fields } = input;
      const where = { id, revision };
      const data = { ...fields, revision: { increment: 1 } };
      const result =
        kind === "merchant"
          ? await tx.merchant.updateMany({ where, data })
          : await tx.artist.updateMany({ where, data });
      if (result.count !== 1) throw conflict();
      const after = await this.find(tx, kind, id);
      await tx.adminAuditLog.create({
        data: {
          actorId,
          targetId: id,
          action: `${kind}.update`,
          details: { before: view(before), after: view(after) },
        },
      });
      return view(after);
    });
  }
}
