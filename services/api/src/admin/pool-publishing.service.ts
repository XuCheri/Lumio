import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  PublishPoolInput,
  SetPoolAvailabilityInput,
  type PoolPublicationHistory,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { PoolDraftService } from "./pool-draft.service";
import {
  ItemPublication,
  PoolPublication,
  previewPath,
} from "../catalog/publication";
import { artistCredits, merchantView } from "../catalog/attribution";

const changed = () =>
  new ConflictException("草稿、素材或发布状态已更新，请重新载入后操作");
@Injectable()
export class PoolPublishingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PoolDraftService) private readonly drafts: PoolDraftService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}
  private async writer(tx: Prisma.TransactionClient, actor: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "AdminAccount" WHERE id = ${actor} AND role = 'owner' AND "disabledAt" IS NULL FOR SHARE`;
    if (!rows.length) throw new ForbiddenException("当前账号无发布权限");
  }
  private async capture(id: string, tx: Prisma.TransactionClient) {
    const view = await this.drafts.get(id, tx);
    const merchant = view.config.merchantId
      ? await tx.merchant.findUnique({
          where: { id: view.config.merchantId },
          include: { artists: { orderBy: { artistId: "asc" } } },
        })
      : null;
    const products = await tx.product.findMany({
      where: { id: { in: view.config.items.map((i) => i.productId) } },
      orderBy: { id: "asc" },
      include: {
        artists: { orderBy: { position: "asc" }, include: { artist: true } },
        currentUpload: { include: { files: { orderBy: { id: "asc" } } } },
      },
    });
    return { view, merchant, products };
  }
  private ready(state: Awaited<ReturnType<PoolPublishingService["capture"]>>) {
    if (state.view.status !== "draft")
      throw new ConflictException("请先恢复已归档草稿");
    if (state.view.preparationIssues.length)
      throw new BadRequestException(state.view.preparationIssues);
  }
  private fingerprint(
    state: Awaited<ReturnType<PoolPublishingService["capture"]>>,
  ) {
    return JSON.stringify({
      title: state.view.title,
      config: state.view.config,
      revision: state.view.revision,
      status: state.view.status,
      merchant: state.merchant,
      products: state.products,
    });
  }
  private async replay(
    tx: Prisma.TransactionClient,
    id: string,
    input: PublishPoolInput,
  ) {
    const version = await tx.poolVersion.findUnique({
      where: { id: input.requestId },
      include: { pool: true },
    });
    if (!version) return null;
    const snapshot = PoolPublication.safeParse(version.publication);
    if (
      version.pool.sourceDraftId !== id ||
      version.draftRevision !== input.draftRevision ||
      !snapshot.success ||
      snapshot.data.previousPoolRevision !== input.poolRevision
    )
      throw changed();
    return this.drafts.get(id, tx);
  }
  async publish(id: string, raw: PublishPoolInput, actor: string) {
    const parsed = PublishPoolInput.safeParse(raw);
    if (!parsed.success) throw new BadRequestException("发布参数无效");
    const input = parsed.data;
    const replay = await this.prisma.$transaction(async (tx) => {
      await this.writer(tx, actor);
      return this.replay(tx, id, input);
    });
    if (replay) return replay;
    const before = await this.prisma.$transaction(
      (tx) => this.capture(id, tx),
      { isolationLevel: "RepeatableRead" },
    );
    this.ready(before);
    if (
      before.view.revision !== input.draftRevision ||
      (before.view.publication?.revision ?? 0) !== input.poolRevision
    )
      throw changed();
    if (before.view.publication?.draftRevision === input.draftRevision)
      throw new ConflictException("此草稿修订已经发布；停售后请重新开售原版本");

    // Network work is outside database locks. Re-read and compare all dependencies under locks before commit.
    await this.storage.assertPrivateBucket();
    for (let offset = 0; offset < before.products.length; offset += 4) {
      await Promise.all(
        before.products.slice(offset, offset + 4).map(async (product) => {
          const upload = product.currentUpload!;
          const original = upload.files.find(
            (f) => f.kind === "original_master",
          )!;
          const preview = upload.files.find((f) => f.kind === "preview")!;
          if (!original.sha256 || !preview.sha256)
            throw new BadRequestException("素材缺少完整性校验，请重新上传");
          await this.storage.assertObject(
            original.storageKey,
            original.bytes,
            original.sha256,
          );
          await this.storage.readPreview(
            preview.storageKey,
            preview.bytes,
            preview.sha256,
          );
          await this.storage.assertAnonymousDenied(original.storageKey);
          await this.storage.assertAnonymousDenied(preview.storageKey);
        }),
      );
    }
    return this.prisma
      .$transaction(
        async (tx) => {
          await this.writer(tx, actor);
          await tx.$queryRaw`SELECT id FROM "PoolDraft" WHERE id = ${id}::uuid FOR UPDATE`;
          const replay = await this.replay(tx, id, input);
          if (replay) return replay;
          const merchantId = before.merchant!.id;
          await tx.$queryRaw`SELECT id FROM "Merchant" WHERE id = ${merchantId} FOR UPDATE`;
          const artistIds = [
            ...new Set(
              before.products.flatMap((p) => p.artists.map((a) => a.artistId)),
            ),
          ].sort();
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM "Artist" WHERE id IN (${Prisma.join(artistIds)}) ORDER BY id FOR UPDATE`,
          );
          const productIds = before.products.map((p) => p.id);
          // Keep source edits out while allowing an in-flight draw's product FK key-share lock.
          // FOR UPDATE here would form a Product -> Pool -> Product cycle with entitlement creation.
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM "Product" WHERE id IN (${Prisma.join(productIds)}) ORDER BY id FOR NO KEY UPDATE`,
          );
          let pool = await tx.pool.findUnique({ where: { sourceDraftId: id } });
          if (pool) {
            await tx.$queryRaw`SELECT id FROM "Pool" WHERE id = ${pool.id} FOR UPDATE`;
            pool = await tx.pool.findUniqueOrThrow({ where: { id: pool.id } });
          }
          if ((pool?.releaseRevision ?? 0) !== input.poolRevision)
            throw changed();
          const current = await this.capture(id, tx);
          this.ready(current);
          if (this.fingerprint(current) !== this.fingerprint(before))
            throw changed();
          const config = current.view.config;
          const snapshot = PoolPublication.parse({
            title: current.view.title,
            merchant: merchantView(current.merchant),
            tier: config.tier,
            currency: config.currency,
            unitPriceAmount: config.unitPriceAmount,
            startsAt: config.startsAt,
            endsAt: config.endsAt,
            pityEvery: config.pityEvery,
            themes: config.themes,
            previousPoolRevision: input.poolRevision,
          });
          const prior = pool
            ? await tx.poolVersion.findFirst({
                where: { poolId: pool.id },
                orderBy: { version: "desc" },
              })
            : null;
          const versionNumber = (prior?.version ?? 0) + 1;
          const data = {
            title: snapshot.title,
            tier: snapshot.tier,
            merchantId,
            shopName: snapshot.merchant.displayName,
            unitPriceAmount: snapshot.unitPriceAmount,
            unitPriceCcy: snapshot.currency,
            status: "live" as const,
            startsAt: snapshot.startsAt ? new Date(snapshot.startsAt) : null,
            endsAt: snapshot.endsAt ? new Date(snapshot.endsAt) : null,
            collectionTotal: config.items.length,
            releaseRevision: input.poolRevision + 1,
          };
          pool = pool
            ? await tx.pool.update({ where: { id: pool.id }, data })
            : await tx.pool.create({
                data: { ...data, id, sourceDraftId: id },
              });
          await tx.poolVersion.updateMany({
            where: { poolId: pool.id, isCurrent: true },
            data: { isCurrent: false },
          });
          const byId = new Map(current.products.map((p) => [p.id, p]));
          await tx.poolVersion.create({
            data: {
              id: input.requestId,
              poolId: pool.id,
              version: versionNumber,
              draftRevision: input.draftRevision,
              publication: snapshot,
              pityEvery: snapshot.pityEvery,
              duplicatePolicy: "重复款保留并累计数量",
              isCurrent: true,
              items: {
                create: config.items.map((item, index) => {
                  const product = byId.get(item.productId)!;
                  const upload = product.currentUpload!;
                  const itemId = `${input.requestId}-${index}`;
                  return {
                    id: itemId,
                    productId: product.id,
                    name: product.title,
                    rarity: item.rarity,
                    rate: item.weightBps / 10000,
                    totalStock: item.stock,
                    remainingStock: item.stock,
                    thumbUrl: previewPath(itemId),
                    artworkUploadId: upload.id,
                    publication: ItemPublication.parse({
                      productId: product.id,
                      title: product.title,
                      category: product.category,
                      deliveryType: product.deliveryType,
                      artists: artistCredits(product),
                      commercialAllowed: product.commercialAllowed,
                      uploadId: upload.id,
                      originalVariantId: upload.files.find(
                        (f) => f.kind === "original_master",
                      )!.id,
                      previewVariantId: upload.files.find(
                        (f) => f.kind === "preview",
                      )!.id,
                    }),
                  };
                }),
              },
            },
          });
          await tx.pool.update({
            where: { id: pool.id },
            data: { coverUrl: previewPath(`${input.requestId}-0`) },
          });
          await tx.adminAuditLog.create({
            data: {
              actorId: actor,
              action: "pool.publish",
              targetId: pool.id,
              details: {
                versionId: input.requestId,
                version: versionNumber,
                draftRevision: input.draftRevision,
                releaseRevision: input.poolRevision + 1,
              },
            },
          });
          return this.drafts.get(id, tx);
        },
        { timeout: 30000 },
      )
      .catch((error) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
          throw changed();
        throw error;
      });
  }
  async setAvailability(
    id: string,
    raw: SetPoolAvailabilityInput,
    actor: string,
  ) {
    const parsed = SetPoolAvailabilityInput.safeParse(raw);
    if (!parsed.success) throw new BadRequestException("发布状态参数无效");
    const input = parsed.data;
    return this.prisma.$transaction(async (tx) => {
      await this.writer(tx, actor);
      await tx.$queryRaw`SELECT id FROM "PoolDraft" WHERE id = ${id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Pool" WHERE "sourceDraftId" = ${id}::uuid FOR UPDATE`;
      const pool = await tx.pool.findUnique({ where: { sourceDraftId: id } });
      if (!pool) throw new NotFoundException("尚未发布奖池");
      if (pool.releaseRevision !== input.poolRevision) {
        if (
          pool.releaseRevision === input.poolRevision + 1 &&
          pool.status === input.status
        )
          return this.drafts.get(id, tx);
        throw changed();
      }
      if (pool.status === input.status) return this.drafts.get(id, tx);
      if (input.status === "live" && pool.endsAt && pool.endsAt <= new Date())
        throw new ConflictException("原版本已到期，请调整草稿后发布新版本");
      await tx.pool.update({
        where: { id: pool.id },
        data: { status: input.status, releaseRevision: { increment: 1 } },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId: actor,
          action: "pool.availability",
          targetId: pool.id,
          details: {
            before: pool.status,
            after: input.status,
            releaseRevision: input.poolRevision + 1,
          },
        },
      });
      return this.drafts.get(id, tx);
    });
  }
  async history(id: string): Promise<PoolPublicationHistory> {
    const pool = await this.prisma.pool.findUnique({
      where: { sourceDraftId: id },
      include: {
        versions: { orderBy: { version: "desc" }, include: { items: true } },
      },
    });
    if (!pool) {
      await this.drafts.get(id);
      return [];
    }
    return pool.versions.map((v) => {
      const snapshot = PoolPublication.parse(v.publication);
      return {
        id: v.id,
        version: v.version,
        title: snapshot.title,
        draftRevision: v.draftRevision!,
        publishedAt: v.publishedAt.toISOString(),
        current: v.isCurrent,
        unitPriceAmount: snapshot.unitPriceAmount,
        currency: snapshot.currency,
        totalStock: v.items.reduce((s, i) => s + i.totalStock, 0),
        remainingStock: v.items.reduce((s, i) => s + i.remainingStock, 0),
      };
    });
  }
}
