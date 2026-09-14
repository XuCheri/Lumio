import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, type HomeAdImage } from "@prisma/client";
import {
  HOME_AD_IMAGE_MAX_BYTES,
  HomeAdImageView,
  homeAdImageUrl,
  homeAdImagePreviewUrl,
  parseHomeAdImageUrl,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { prepareHomeAdImage } from "./home-ad-image";

const LEASE_MS = 120_000;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (value: string) => value.length === 36 && UUID.test(value);
const isAdId = (value: string) =>
  value.length === 36 &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function identifiers(adId: string, imageId: string) {
  if (!isAdId(adId) || !isUuid(imageId))
    throw new BadRequestException("广告或上传编号无效");
}
function view(row: HomeAdImage): HomeAdImageView {
  const imageUrl = homeAdImageUrl(row.adId, row.id);
  return HomeAdImageView.parse({
    id: row.id,
    adId: row.adId,
    status: "ready",
    imageUrl,
    previewUrl: homeAdImagePreviewUrl(imageUrl),
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    mime: "image/webp",
  });
}

@Injectable()
export class HomeAdImagesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}

  private async writer(tx: Prisma.TransactionClient, actorId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "AdminAccount" WHERE id=${actorId} AND role='owner' AND "disabledAt" IS NULL FOR SHARE`;
    if (!rows.length) throw new ForbiddenException("后台上传权限已失效");
  }
  private async lock(tx: Prisma.TransactionClient, id: string) {
    // The row may not exist yet; a row SELECT FOR UPDATE alone cannot protect first issuance.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`home-ad-image:${id}`}, 0))`;
  }
  async upload(
    adId: string,
    requestId: string,
    file: Express.Multer.File,
    actorId: string,
  ) {
    identifiers(adId, requestId);
    requestId = requestId.toLowerCase();
    this.storage.settings();
    const prepared = await prepareHomeAdImage(file.buffer, adId);
    const leaseToken = randomUUID();
    const reserved = await this.prisma.$transaction(async (tx) => {
      await this.writer(tx, actorId);
      await this.lock(tx, requestId);
      const existing = await tx.homeAdImage.findUnique({
        where: { id: requestId },
      });
      if (existing) {
        if (
          existing.adId !== adId ||
          existing.actorId !== actorId ||
          existing.requestHash !== prepared.requestHash
        )
          throw new ConflictException(
            "此上传编号已用于其他广告、账号或文件，请重新选择图片",
          );
        if (existing.status === "ready") return { row: existing, replay: true };
        // Older binaries or changed encoder versions must not overwrite this request's committed bytes.
        if (
          existing.sha256 !== prepared.sha256 ||
          existing.bytes !== prepared.bytes ||
          existing.width !== prepared.width ||
          existing.height !== prepared.height
        )
          throw new ConflictException(
            "图片处理结果已变化，请重新选择图片后上传",
          );
        if (
          existing.status === "pending" &&
          existing.leaseUntil &&
          existing.leaseUntil.getTime() > Date.now()
        )
          throw new ConflictException(
            "本次上传正在处理中，请稍后使用同一文件重试",
          );
      }
      const data = {
        status: "pending" as const,
        leaseToken,
        leaseUntil: new Date(Date.now() + LEASE_MS),
      };
      const row = existing
        ? await tx.homeAdImage.update({ where: { id: requestId }, data })
        : await tx.homeAdImage.create({
            data: {
              id: requestId,
              adId,
              actorId,
              requestHash: prepared.requestHash,
              objectKey: `private/home-ads/${adId}/${requestId}/${prepared.sha256}.webp`,
              sha256: prepared.sha256,
              bytes: prepared.bytes,
              width: prepared.width,
              height: prepared.height,
              ...data,
            },
          });
      return { row, replay: false };
    });
    if (reserved.replay) {
      await this.read(adId, requestId);
      return view(reserved.row);
    }
    try {
      await this.storage.assertPrivateBucket();
      // A private ACL can coexist with an anonymous bucket policy. Probe this
      // upload's prefix before any real image is written. Each lease owns only
      // its harmless probe, so cleanup cannot remove another lease's object.
      const probeKey = `private/home-ads/${adId}/${requestId}/privacy-probe-${leaseToken}.webp`;
      try {
        await this.storage.putPrivate(
          probeKey,
          Buffer.from("Lumio private storage probe"),
          "text/plain",
        );
        await this.storage.assertAnonymousDenied(probeKey);
      } finally {
        // Failed cleanup may leave a harmless probe, never a user's source image.
        await this.storage.remove(probeKey).catch(() => undefined);
      }
      // Every lease for this request writes identical normalized bytes. Never store the original upload.
      await this.storage.putPrivate(
        reserved.row.objectKey,
        prepared.data,
        "image/webp",
      );
      await this.readObject(reserved.row);
      const ready = await this.prisma.$transaction(async (tx) => {
        await this.writer(tx, actorId);
        await this.lock(tx, requestId);
        const current = await tx.homeAdImage.findUniqueOrThrow({
          where: { id: requestId },
        });
        if (current.status === "ready") return current;
        if (
          current.status !== "pending" ||
          current.leaseToken !== leaseToken ||
          !current.leaseUntil ||
          current.leaseUntil.getTime() <= Date.now()
        )
          throw new ConflictException("本次上传租约已失效，请使用同一文件重试");
        const result = await tx.homeAdImage.update({
          where: { id: requestId },
          data: {
            status: "ready",
            leaseToken: null,
            leaseUntil: null,
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: "home-ad.image-upload",
            targetId: adId,
            details: {
              imageId: requestId,
              sha256: result.sha256,
              bytes: result.bytes,
              width: result.width,
              height: result.height,
            },
          },
        });
        return result;
      });
      return view(ready);
    } catch (error) {
      // This predicate cannot revoke a newer lease. An uncertain database commit
      // may already be ready; preserve its record and object for exact replay.
      try {
        await this.prisma.homeAdImage.updateMany({
          where: { id: requestId, status: "pending", leaseToken },
          data: { status: "failed", leaseToken: null, leaseUntil: null },
        });
      } catch {
        // Preserve a pending intent when the database is unavailable; an expired lease can recover it.
      }
      if (
        error instanceof ConflictException ||
        error instanceof ForbiddenException ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      throw new ServiceUnavailableException(
        "图片保存尚未完成，请使用同一文件重试",
      );
    }
  }

  /** Private reads are available only through guarded admin routes or an authorized public ad. */
  async read(adId: string, imageId: string) {
    if (!isAdId(adId) || !isUuid(imageId))
      throw new NotFoundException("广告图片不存在");
    const row = await this.prisma.homeAdImage.findFirst({
      where: { id: imageId, adId, status: "ready" },
    });
    if (!row) throw new NotFoundException("广告图片不存在或尚未保存完成");
    return this.readObject(row);
  }
  private async readObject(row: HomeAdImage) {
    await this.storage.assertPrivateBucket();
    await this.storage.assertAnonymousDenied(row.objectKey);
    return this.storage.readPrivate(
      row.objectKey,
      row.bytes,
      row.sha256,
      HOME_AD_IMAGE_MAX_BYTES,
    );
  }
  /** Shared URL parsing already rejects arbitrary local paths. Ready ownership is checked again at writes. */
  async validateReference(
    adId: string,
    url: string,
    verifyStorage = false,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const reference = parseHomeAdImageUrl(url);
    if (!reference) {
      if (url.startsWith("/"))
        throw new BadRequestException("广告图片地址无效");
      return;
    }
    if (reference.adId !== adId)
      throw new BadRequestException("此图片不属于当前广告");
    const row = await tx.homeAdImage.findFirst({
      where: { id: reference.imageId, adId: reference.adId, status: "ready" },
    });
    if (!row || homeAdImageUrl(row.adId, row.id) !== url)
      throw new BadRequestException("广告图片尚未保存完成，请先上传");
    if (verifyStorage) await this.readObject(row);
  }
}
