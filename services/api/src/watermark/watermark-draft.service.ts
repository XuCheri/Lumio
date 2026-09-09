import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  Prisma,
  type WatermarkDraft,
  type WatermarkMaterial,
} from "@prisma/client";
import {
  SaveWatermarkDraftInput,
  WatermarkDraftView,
  WatermarkRecipe,
  watermarkAssetRefs,
  WATERMARK_ASSET_MAX_BYTES,
  WATERMARK_ASSET_MAX_SIDE,
  type WatermarkMaterialView,
} from "@lumio/shared";
import sharp from "sharp";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { prepareArtworkImage } from "../admin/artwork-image";

const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const validateId = (id: string) => {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  )
    throw new BadRequestException("标识无效");
};
const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const layerCount = (recipe: WatermarkRecipe) => {
  const layers = [...recipe.doc.layers];
  for (let i = 0; i < layers.length; i++)
    layers.push(...(layers[i]!.children ?? []));
  return layers.length;
};

@Injectable()
export class WatermarkDraftService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}

  private async lockUser(tx: Prisma.TransactionClient, userId: string) {
    const users = await tx.$queryRaw<
      { deletedAt: Date | null }[]
    >`SELECT "deletedAt" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
    if (!users.length || users[0]!.deletedAt)
      throw new UnauthorizedException("登录已失效，请重新登录");
  }
  private view(row: WatermarkDraft) {
    return WatermarkDraftView.parse({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  }
  async list(
    userId: string,
    query: {
      page: number;
      pageSize: number;
      status: "draft" | "archived";
      q?: string;
    },
  ) {
    const where: Prisma.WatermarkDraftWhereInput = {
      userId,
      status: query.status,
      ...(query.q?.trim()
        ? { title: { contains: query.q.trim(), mode: "insensitive" } }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.watermarkDraft.findMany({
          where,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: {
            id: true,
            title: true,
            status: true,
            revision: true,
            layerCount: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        this.prisma.watermarkDraft.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      items: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
  async get(userId: string, id: string) {
    validateId(id);
    const row = await this.prisma.watermarkDraft.findFirst({
      where: { id, userId },
    });
    if (!row) throw new NotFoundException("流程不存在");
    return this.view(row);
  }
  async save(userId: string, id: string, value: unknown) {
    validateId(id);
    const parsed = SaveWatermarkDraftInput.safeParse(value);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? "流程内容无效",
      );
    const input = parsed.data;
    const requestHash = digest(JSON.stringify({ id, ...input }));
    return this.prisma.$transaction(
      async (tx) => {
        // One user's writes serialize across drafts, material reservations and account deletion.
        await this.lockUser(tx, userId);
        const replay = await tx.watermarkDraftRevision.findUnique({
          where: { userId_requestId: { userId, requestId: input.requestId } },
        });
        const current = await tx.watermarkDraft.findUnique({ where: { id } });
        if (current && current.userId !== userId)
          throw new NotFoundException("流程不存在");
        if (replay) {
          if (replay.requestHash !== requestHash || replay.draftId !== id)
            throw new ConflictException(
              "保存请求标识已用于其他内容，请重新保存",
            );
          if (!current || current.revision !== replay.revision)
            throw new ConflictException(
              "此请求已经保存，但流程随后又被更新，请重新打开",
            );
          return this.view(current);
        }
        if (input.revision !== (current?.revision ?? 0))
          throw new ConflictException(
            "流程已在其他页面更新，请重新打开后编辑；当前修改仍保留在编辑器",
          );
        if (!current && input.status !== "draft")
          throw new BadRequestException("新流程必须先保存为草稿");
        if (
          !current &&
          (await tx.watermarkDraft.count({ where: { userId } })) >= 200
        )
          throw new HttpException("云端流程数量已达当前上限（200 个）", 422);
        const ids = watermarkAssetRefs(input.recipe).map((ref) =>
          ref.slice("wm-asset:".length),
        );
        const assets = await tx.watermarkMaterial.findMany({
          where: { id: { in: ids }, userId, status: "ready" },
        });
        if (assets.length !== ids.length)
          throw new BadRequestException(
            "流程引用了未上传完成或不属于当前账号的素材",
          );
        if (assets.reduce((sum, a) => sum + a.bytes, 0) > 32 * 1024 * 1024)
          throw new BadRequestException("单个流程的素材总量不能超过 32 MB");
        const data = {
          title: input.title,
          status: input.status,
          recipe: json(input.recipe),
          layerCount: layerCount(input.recipe),
          revision: input.revision + 1,
        };
        const row = current
          ? await tx.watermarkDraft.update({ where: { id }, data })
          : await tx.watermarkDraft.create({ data: { id, userId, ...data } });
        await tx.watermarkDraftRevision.create({
          data: {
            draftId: id,
            userId,
            revision: row.revision,
            requestId: input.requestId,
            requestHash,
            title: row.title,
            status: row.status,
            recipe: row.recipe as Prisma.InputJsonValue,
            // userId is inherited from the composite revision relation by Prisma.
            materials: { create: ids.map((materialId) => ({ materialId })) },
          },
        });
        return this.view(row);
      },
      { timeout: 15000 },
    );
  }

  private materialView(row: WatermarkMaterial): WatermarkMaterialView {
    return {
      id: row.id,
      ref: `wm-asset:${row.id}`,
      mime: "image/webp",
      bytes: row.bytes,
      width: row.width,
      height: row.height,
      sha256: row.sha256,
    };
  }
  async upload(
    userId: string,
    id: string,
    file: Pick<Express.Multer.File, "buffer" | "originalname">,
  ) {
    validateId(id);
    if (!file.buffer.length || file.buffer.length > WATERMARK_ASSET_MAX_BYTES)
      throw new BadRequestException("水印素材不能超过 8 MB");
    const prepared = await prepareArtworkImage(file, { maxBytes: WATERMARK_ASSET_MAX_BYTES, maxPixels: WATERMARK_ASSET_MAX_SIDE ** 2, maxSide: WATERMARK_ASSET_MAX_SIDE });
    if (
      prepared.metadata.width > WATERMARK_ASSET_MAX_SIDE ||
      prepared.metadata.height > WATERMARK_ASSET_MAX_SIDE
    )
      throw new BadRequestException("水印素材单边不能超过 4096 像素");
    // Decode/re-encode rather than retain metadata, embedded payloads or arbitrary file types.
    const { data, info } = await sharp(file.buffer, {
      limitInputPixels: 4096 * 4096,
      failOn: "warning",
    })
      .rotate()
      .toColourspace("srgb")
      .webp({ lossless: true })
      .toBuffer({ resolveWithObject: true });
    if (data.length > WATERMARK_ASSET_MAX_BYTES)
      throw new BadRequestException("图片转换后超过 8 MB，请缩小素材后上传");
    const inputSha256 = digest(file.buffer),
      sha256 = digest(data),
      token = randomUUID();
    const row = await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const existing = await tx.watermarkMaterial.findUnique({ where: { id } });
      if (existing && existing.userId !== userId)
        throw new NotFoundException("素材不存在");
      if (
        existing &&
        (existing.inputSha256 !== inputSha256 || existing.sha256 !== sha256)
      )
        throw new ConflictException("素材标识不能用于另一张图片");
      if (existing?.status === "ready") return existing;
      if (
        existing?.status === "pending" &&
        existing.leaseUntil &&
        existing.leaseUntil > new Date()
      )
        throw new ConflictException("这张素材正在上传，请稍后重试");
      if (!existing) {
        const usage = await tx.watermarkMaterial.aggregate({
          where: { userId },
          _sum: { bytes: true },
          _count: { id: true },
        });
        if (
          usage._count.id >= 1000 ||
          (usage._sum.bytes ?? 0) + data.length > 256 * 1024 * 1024
        )
          throw new HttpException("当前账号素材空间已达上限", 422);
      }
      const lease = {
        status: "pending",
        leaseToken: token,
        leaseUntil: new Date(Date.now() + 120000),
      };
      return existing
        ? tx.watermarkMaterial.update({ where: { id }, data: lease })
        : tx.watermarkMaterial.create({
            data: {
              id,
              userId,
              inputSha256,
              sha256,
              bytes: data.length,
              width: info.width,
              height: info.height,
              objectKey: `private/watermark-materials/${userId}/${id}/image.webp`,
              ...lease,
            },
          });
    });
    if (row.status === "ready") return this.materialView(row);
    const probe = `${row.objectKey}.${token}.probe`;
    try {
      await this.storage.assertPrivateBucket();
      await this.storage.putPrivate(
        probe,
        Buffer.from("lumio-private-probe"),
        "application/octet-stream",
      );
      await this.storage.assertAnonymousDenied(probe);
      await this.storage.remove(probe);
      await this.storage.putPrivate(row.objectKey, data, "image/webp");
      await this.storage.assertObject(row.objectKey, row.bytes, row.sha256);
      await this.storage.assertAnonymousDenied(row.objectKey);
      await this.prisma.$transaction(async (tx) => {
        await this.lockUser(tx, userId);
        const updated = await tx.watermarkMaterial.updateMany({
          where: { id, userId, status: "pending", leaseToken: token },
          data: { status: "ready", leaseToken: null, leaseUntil: null },
        });
        if (updated.count !== 1)
          throw new ConflictException("素材上传状态已变化，请重试");
      });
      return this.materialView(row);
    } catch (error) {
      await this.prisma.watermarkMaterial.updateMany({
        where: { id, userId, status: "pending", leaseToken: token },
        data: { status: "failed", leaseToken: null, leaseUntil: null },
      });
      // The deterministic image key remains attached to its durable row for safe same-file retry.
      // Never delete it here: another lease may already have finished writing the same bytes.
      throw error;
    } finally {
      await this.storage.remove(probe).catch(() => undefined);
    }
  }
  async readMaterial(userId: string, id: string) {
    validateId(id);
    const row = await this.prisma.watermarkMaterial.findFirst({
      where: { id, userId, status: "ready" },
    });
    if (!row) throw new NotFoundException("素材不存在或尚未上传完成");
    await this.storage.assertPrivateBucket();
    await this.storage.assertAnonymousDenied(row.objectKey);
    return this.storage.readPrivate(
      row.objectKey,
      row.bytes,
      row.sha256,
      WATERMARK_ASSET_MAX_BYTES,
    );
  }
}
