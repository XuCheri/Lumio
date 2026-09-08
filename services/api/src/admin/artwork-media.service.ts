import { randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, type ArtworkUpload } from "@prisma/client";
import {
  ArtworkUploadMetadata,
  type ArtworkMediaView,
  type ArtworkUploadInput,
  type ArtworkUploadView,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { prepareArtworkImage } from "./artwork-image";

const LEASE_MS = 120_000;
const include = {
  currentUpload: true,
  variants: { where: { artworkUploadId: null }, select: { id: true }, take: 1 },
  _count: { select: { poolItems: true, entitlements: true } },
} satisfies Prisma.ProductInclude;
type Product = Prisma.ProductGetPayload<{ include: typeof include }>;
function blocked(product: Product): string | null {
  if (product.managementStatus !== "draft" || product.deliveryType !== "image")
    return "仅图片草稿可以上传母版";
  if (product._count.poolItems || product._count.entitlements)
    return "作品已被奖池或权益引用，请通过后续版本管理调整";
  if (product.variants.length) return "作品已有历史文件，不能直接替换";
  return null;
}
export function artworkObjectKeys(
  row: Pick<ArtworkUpload, "id" | "productId" | "metadata">,
) {
  const meta = ArtworkUploadMetadata.parse(row.metadata);
  const prefix = `private/artworks/${encodeURIComponent(row.productId)}/${row.id}`;
  return {
    original: `${prefix}/original.${meta.mime === "image/jpeg" ? "jpg" : meta.mime.split("/")[1]}`,
    preview: `${prefix}/preview.webp`,
    probe: `${prefix}/privacy-probe`,
  };
}
function view(
  row: ArtworkUpload,
  currentUploadId: string | null,
): ArtworkUploadView {
  return {
    ...ArtworkUploadMetadata.parse(row.metadata),
    id: row.id,
    status: row.status,
    current: row.id === currentUploadId,
    cleanupComplete: row.cleanupComplete,
    error:
      row.errorCode === "upload_failed"
        ? "上传未完成，可使用同一文件重试"
        : row.errorCode === "cleanup_failed"
          ? "清理未完成，请重试"
          : null,
    createdAt: row.createdAt.toISOString(),
    previewUrl:
      row.status === "ready"
        ? `/api/admin/artworks/${encodeURIComponent(row.productId)}/media/${row.id}/preview`
        : null,
  };
}

@Injectable()
export class ArtworkMediaService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}
  private async writer(tx: Prisma.TransactionClient, actorId: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "AdminAccount" WHERE id = ${actorId} AND role = 'owner' AND "disabledAt" IS NULL FOR SHARE`;
    if (!rows.length) throw new ForbiddenException("后台操作权限已失效");
  }
  private async product(
    id: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const product = await tx.product.findUnique({ where: { id }, include });
    if (!product) throw new NotFoundException("作品不存在");
    return product;
  }
  async get(productId: string): Promise<ArtworkMediaView> {
    return this.prisma.$transaction(
      async (tx) => {
        const product = await this.product(productId, tx);
        const uploads = await tx.artworkUpload.findMany({
          where: { productId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 20,
        });
        const reason = blocked(product);
        return {
          productId,
          revision: product.mediaRevision,
          canUpload: !reason,
          blockedReason: reason,
          storageConfigured: this.storage.missingKeys().length === 0,
          current: product.currentUpload
            ? view(product.currentUpload, product.currentUploadId)
            : null,
          uploads: uploads.map((row) => view(row, product.currentUploadId)),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async upload(
    productId: string,
    input: ArtworkUploadInput,
    file: Express.Multer.File,
    actorId: string,
  ): Promise<ArtworkUploadView> {
    const before = await this.product(productId);
    const reason = blocked(before);
    if (reason) throw new ConflictException(reason);
    this.storage.settings();
    const prepared = await prepareArtworkImage(file);
    const token = randomUUID();
    const reserved = await this.prisma
      .$transaction(async (tx) => {
        await this.writer(tx, actorId);
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
        const product = await this.product(productId, tx);
        const row = await tx.artworkUpload.findUnique({
          where: { id: input.requestId },
        });
        if (row) {
          const same =
            row.productId === productId &&
            row.actorId === actorId &&
            row.requestRevision === input.revision &&
            JSON.stringify(ArtworkUploadMetadata.parse(row.metadata)) ===
              JSON.stringify(prepared.metadata);
          if (!same)
            throw new ConflictException(
              "此上传编号已用于其他文件，请重新选择文件",
            );
          if (row.status === "ready")
            return { row, current: product.currentUploadId, replay: true };
          if (row.status === "discarded")
            throw new ConflictException("该上传已放弃，请重新选择文件");
          if (
            row.status === "pending" &&
            row.leaseUntil &&
            row.leaseUntil.getTime() > Date.now()
          )
            throw new ConflictException("同一次上传正在处理中，请稍后刷新状态");
        }
        const denied = blocked(product);
        if (denied) throw new ConflictException(denied);
        if (product.mediaRevision !== input.revision)
          throw new ConflictException("母版已更新，请刷新后重新上传");
        const data = {
          metadata: prepared.metadata,
          leaseToken: token,
          leaseUntil: new Date(Date.now() + LEASE_MS),
          status: "pending" as const,
          errorCode: null,
        };
        const attempt = row
          ? await tx.artworkUpload.update({ where: { id: row.id }, data })
          : await tx.artworkUpload.create({
              data: {
                id: input.requestId,
                productId,
                actorId,
                requestRevision: input.revision,
                ...data,
              },
            });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: "artwork.upload_start",
            targetId: productId,
            details: {
              uploadId: attempt.id,
              sha256: prepared.metadata.sha256,
              bytes: prepared.metadata.bytes,
            },
          },
        });
        return {
          row: attempt,
          current: product.currentUploadId,
          replay: false,
        };
      })
      .catch((error) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
          throw new ConflictException("此上传编号已被使用，请刷新后重试");
        throw error;
      });
    if (reserved.replay) return view(reserved.row, reserved.current);
    const keys = artworkObjectKeys(reserved.row);
    const assertLease = async () => {
      const current = await this.prisma.artworkUpload.findUnique({
        where: { id: input.requestId },
      });
      if (
        !current ||
        current.status !== "pending" ||
        current.leaseToken !== token ||
        !current.leaseUntil ||
        current.leaseUntil.getTime() <= Date.now()
      )
        throw new ConflictException("上传处理已超时或状态已改变，请刷新后重试");
    };
    try {
      await this.storage.assertPrivateBucket();
      await assertLease();
      await this.storage.putPrivate(
        keys.probe,
        Buffer.from("Lumio private storage probe"),
        "text/plain",
      );
      await this.storage.assertAnonymousDenied(keys.probe);
      await assertLease();
      await this.storage.putPrivate(
        keys.original,
        prepared.original,
        prepared.metadata.mime,
      );
      await this.storage.assertAnonymousDenied(keys.original);
      await assertLease();
      await this.storage.putPrivate(
        keys.preview,
        prepared.preview,
        "image/webp",
      );
      await this.storage.assertAnonymousDenied(keys.preview);
      await this.storage.remove(keys.probe);
      return await this.prisma.$transaction(async (tx) => {
        await this.writer(tx, actorId);
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "ArtworkUpload" WHERE id = ${input.requestId} FOR UPDATE`;
        const product = await this.product(productId, tx);
        const row = await tx.artworkUpload.findUniqueOrThrow({
          where: { id: input.requestId },
        });
        if (
          row.status !== "pending" ||
          row.leaseToken !== token ||
          !row.leaseUntil ||
          row.leaseUntil.getTime() <= Date.now()
        )
          throw new ConflictException(
            "上传处理已超时或状态已改变，请刷新后重试",
          );
        if (blocked(product) || product.mediaRevision !== input.revision)
          throw new ConflictException("作品状态或母版已更新，请刷新后重试");
        const meta = prepared.metadata;
        await tx.fileVariant.createMany({
          data: [
            {
              id: `${row.id}-original`,
              productId,
              artworkUploadId: row.id,
              kind: "original_master",
              storageKey: keys.original,
              mime: meta.mime,
              bytes: meta.bytes,
              sha256: meta.sha256,
              width: meta.width,
              height: meta.height,
            },
            {
              id: `${row.id}-preview`,
              productId,
              artworkUploadId: row.id,
              kind: "preview",
              storageKey: keys.preview,
              mime: "image/webp",
              bytes: meta.previewBytes,
              sha256: meta.previewSha256,
              width: meta.previewWidth,
              height: meta.previewHeight,
            },
          ],
        });
        const after = await tx.artworkUpload.update({
          where: { id: row.id },
          data: { status: "ready", leaseToken: null, leaseUntil: null },
        });
        await tx.product.update({
          where: { id: productId },
          data: { currentUploadId: row.id, mediaRevision: { increment: 1 } },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: "artwork.upload_complete",
            targetId: productId,
            details: {
              uploadId: row.id,
              previousUploadId: product.currentUploadId,
              revision: input.revision + 1,
              sha256: meta.sha256,
            },
          },
        });
        return view(after, row.id);
      });
    } catch (error) {
      // Objects are retained under the durable intent for retry/cleanup, never exposed as ready.
      await this.prisma.artworkUpload
        .updateMany({
          where: { id: input.requestId, leaseToken: token, status: "pending" },
          data: {
            status: "failed",
            errorCode: "upload_failed",
            leaseToken: null,
            leaseUntil: null,
          },
        })
        .catch(() => {});
      // A stale writer may finish an object PUT after an expired intent was cleaned.
      // Keep its durable keys eligible for another cleanup instead of reporting it complete.
      await this.prisma.artworkUpload
        .updateMany({
          where: { id: input.requestId, status: "discarded" },
          data: { cleanupComplete: false, errorCode: "cleanup_failed" },
        })
        .catch(() => {});
      throw error;
    }
  }
  async preview(productId: string, uploadId: string): Promise<Buffer> {
    const row = await this.prisma.artworkUpload.findFirst({
      where: { id: uploadId, productId, status: "ready" },
    });
    if (!row) throw new NotFoundException("预览不存在");
    const meta = ArtworkUploadMetadata.parse(row.metadata);
    return this.storage.readPreview(
      artworkObjectKeys(row).preview,
      meta.previewBytes,
      meta.previewSha256,
    );
  }
  async discard(
    productId: string,
    uploadId: string,
    actorId: string,
  ): Promise<ArtworkUploadView> {
    const discarded = await this.prisma.$transaction(async (tx) => {
      await this.writer(tx, actorId);
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
      await this.product(productId, tx);
      await tx.$queryRaw`SELECT id FROM "ArtworkUpload" WHERE id = ${uploadId} FOR UPDATE`;
      const row = await tx.artworkUpload.findFirst({
        where: { id: uploadId, productId },
      });
      if (!row) throw new NotFoundException("上传记录不存在");
      if (row.status === "ready")
        throw new ConflictException("已完成的母版版本需要保留，不能在此清理");
      if (
        row.status === "pending" &&
        row.leaseUntil &&
        row.leaseUntil.getTime() > Date.now()
      )
        throw new ConflictException("上传仍在处理中，请稍后再清理");
      if (row.status === "discarded") return row;
      const result = await tx.artworkUpload.update({
        where: { id: uploadId },
        data: {
          status: "discarded",
          leaseToken: null,
          leaseUntil: null,
          errorCode: null,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "artwork.upload_discard",
          targetId: productId,
          details: { uploadId },
        },
      });
      return result;
    });
    try {
      for (const key of Object.values(artworkObjectKeys(discarded)))
        await this.storage.remove(key);
      const done = await this.prisma.artworkUpload.update({
        where: { id: uploadId },
        data: { cleanupComplete: true, errorCode: null },
      });
      return view(done, null);
    } catch {
      await this.prisma.artworkUpload
        .updateMany({
          where: { id: uploadId, status: "discarded" },
          data: { cleanupComplete: false, errorCode: "cleanup_failed" },
        })
        .catch(() => {});
      throw new ServiceUnavailableException("临时文件清理未完成，请重试");
    }
  }
}
