import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type HomeAdvertisement } from "@prisma/client";
import {
  CreateHomeAdInput,
  UpdateHomeAdInput,
  HomeAdPlacement,
  isHomeAdEntityTarget,
  homeAdImageUrl,
  parseHomeAdImageUrl,
  type HomeAdFields,
  type HomeAdView,
  type HomeAdTargetOption,
  type PublicHomeAds,
} from "@lumio/shared";
import { HomeAdImagesService } from "./home-ad-images.service";
import { PrismaService } from "../prisma/prisma.service";
import { CatalogService } from "../catalog/catalog.service";
import type { HomeAdQueryDto, HomeAdTargetsQueryDto } from "./home-ads.dto";

type EntityTarget = "pool" | "artist" | "merchant";
type Targets = Record<EntityTarget, Map<string, HomeAdTargetOption>>;
const conflict = () =>
  new ConflictException("广告已被其他操作修改，请重新载入后再保存");
function fields(row: HomeAdvertisement): HomeAdFields {
  return {
    title: row.title,
    subtitle: row.subtitle,
    imageUrl: row.imageUrl,
    placement: row.placement,
    sortOrder: row.sortOrder,
    targetKind: row.targetKind,
    targetId: row.targetId,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
  };
}
function targetLabel(row: HomeAdFields, targets: Targets) {
  return isHomeAdEntityTarget(row.targetKind)
    ? (targets[row.targetKind as EntityTarget].get(row.targetId ?? "")?.label ??
        null)
    : null;
}
function view(row: HomeAdvertisement, targets: Targets, now: Date): HomeAdView {
  const target = targetLabel(fields(row), targets);
  const visibility =
    row.status !== "live"
      ? row.status
      : row.endsAt && row.endsAt <= now
        ? "expired"
        : row.startsAt && row.startsAt > now
          ? "scheduled"
          : isHomeAdEntityTarget(row.targetKind) && !target
            ? "unavailable"
            : "visible";
  return {
    ...fields(row),
    id: row.id,
    status: row.status,
    revision: row.revision,
    visibility,
    targetLabel: target,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
const sameFields = (row: HomeAdvertisement, input: HomeAdFields) =>
  Object.entries(fields(row)).every(
    ([key, value]) => value === input[key as keyof HomeAdFields],
  );

@Injectable()
export class HomeAdsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(HomeAdImagesService) private readonly images: HomeAdImagesService,
  ) {}

  private async writer(tx: Prisma.TransactionClient, actorId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "AdminAccount" WHERE id=${actorId} AND role='owner' AND "disabledAt" IS NULL FOR SHARE`;
    if (!rows.length) throw new ForbiddenException("后台操作权限已失效");
  }

  private async targetMaps(now: Date): Promise<Targets> {
    // Reuse the actual public catalog's version/product visibility rules.
    const pools = await this.catalog.listPools(now);
    const [artists, merchants] = await Promise.all([
      this.prisma.artist.findMany({
        where: {
          id: { in: pools.flatMap((p) => (p.artists ?? []).map((a) => a.id)) },
          status: "active",
        },
        select: { id: true },
      }),
      this.prisma.merchant.findMany({
        where: {
          id: { in: pools.flatMap((p) => (p.merchant ? [p.merchant.id] : [])) },
          status: "active",
        },
        select: { id: true },
      }),
    ]);
    const activeArtists = new Set(artists.map((a) => a.id));
    const activeMerchants = new Set(merchants.map((m) => m.id));
    const result: Targets = {
      pool: new Map(),
      artist: new Map(),
      merchant: new Map(),
    };
    for (const pool of pools) {
      result.pool.set(pool.id, {
        id: pool.id,
        label: pool.title,
        imageUrl: pool.coverUrl,
      });
      for (const artist of pool.artists ?? [])
        if (activeArtists.has(artist.id) && !result.artist.has(artist.id))
          result.artist.set(artist.id, {
            id: artist.id,
            label: artist.displayName,
            imageUrl: pool.coverUrl,
          });
      if (
        pool.merchant &&
        activeMerchants.has(pool.merchant.id) &&
        !result.merchant.has(pool.merchant.id)
      )
        result.merchant.set(pool.merchant.id, {
          id: pool.merchant.id,
          label: pool.merchant.displayName,
          imageUrl: pool.coverUrl,
        });
    }
    return result;
  }
  async targets(query: HomeAdTargetsQueryDto) {
    const targets = (await this.targetMaps(new Date()))[query.kind];
    const q = query.q?.toLocaleLowerCase() ?? "";
    return [...targets.values()]
      .filter(
        (t) => t.label.toLocaleLowerCase().includes(q) || t.id.includes(q),
      )
      .sort(
        (a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id),
      )
      .slice(0, 100);
  }
  async list(query: HomeAdQueryDto) {
    const now = new Date();
    const targets = await this.targetMaps(now);
    const where: Prisma.HomeAdvertisementWhereInput = {
      status: query.status,
      placement: query.placement,
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: "insensitive" } },
              { subtitle: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.homeAdvertisement.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map((r) => view(r, targets, now)),
        total: await tx.homeAdvertisement.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  private async record(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const record = await tx.homeAdvertisement.findUnique({ where: { id } });
    if (!record) throw new NotFoundException("广告不存在");
    return record;
  }
  async get(id: string) {
    const now = new Date();
    return view(await this.record(id), await this.targetMaps(now), now);
  }
  async create(input: CreateHomeAdInput, actorId: string) {
    const parsed = CreateHomeAdInput.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? "广告配置不合法",
      );
    const data = parsed.data;
    await this.images.validateReference(data.id, data.imageUrl);
    const now = new Date();
    const targets = await this.targetMaps(now);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.writer(tx, actorId);
        await this.images.validateReference(data.id, data.imageUrl, false, tx);
        const row = await tx.homeAdvertisement.create({
          data: {
            ...data,
            startsAt: data.startsAt ? new Date(data.startsAt) : null,
            endsAt: data.endsAt ? new Date(data.endsAt) : null,
          },
        });
        const after = view(row, targets, now);
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: "home-ad.create",
            targetId: row.id,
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
      const row = await this.record(data.id);
      if (
        row.revision !== 1 ||
        row.status !== "draft" ||
        !sameFields(row, data)
      )
        throw conflict();
      return view(row, targets, now);
    }
  }
  async update(id: string, input: UpdateHomeAdInput, actorId: string) {
    const parsed = UpdateHomeAdInput.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? "广告配置不合法",
      );
    const data = parsed.data;
    // Storage checks precede locks; the immutable ready record is checked again inside the write transaction.
    await this.images.validateReference(
      id,
      data.imageUrl,
      data.status === "live",
    );
    const now = new Date();
    const targets = await this.targetMaps(now);
    return this.prisma.$transaction(async (tx) => {
      await this.writer(tx, actorId);
      await this.images.validateReference(id, data.imageUrl, false, tx);
      await tx.$queryRaw`SELECT id FROM "HomeAdvertisement" WHERE id = ${id} FOR UPDATE`;
      const row = await this.record(id, tx);
      const same = sameFields(row, data) && row.status === data.status;
      if (row.revision !== data.revision) {
        if (same && row.revision === data.revision + 1)
          return view(row, targets, now);
        throw conflict();
      }
      if (same) return view(row, targets, now);
      if (data.status === "live") {
        if (data.endsAt && new Date(data.endsAt) <= now)
          throw new BadRequestException("结束时间已过，不能上架");
        if (
          isHomeAdEntityTarget(data.targetKind) &&
          !targetLabel(data, targets)
        )
          throw new BadRequestException("跳转目标当前不可公开访问，请重新选择");
      }
      const before = view(row, targets, now);
      const after = view(
        await tx.homeAdvertisement.update({
          where: { id },
          data: {
            ...data,
            revision: { increment: 1 },
            startsAt: data.startsAt ? new Date(data.startsAt) : null,
            endsAt: data.endsAt ? new Date(data.endsAt) : null,
          },
        }),
        targets,
        now,
      );
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "home-ad.update",
          targetId: id,
          details: { before, after },
        },
      });
      return after;
    });
  }
  async publicImage(adId: string, imageId: string): Promise<Buffer> {
    if (!parseHomeAdImageUrl(`/api/catalog/home-ads/${adId}/images/${imageId}`))
      throw new NotFoundException("广告图片不存在");
    const imageUrl = homeAdImageUrl(adId, imageId);
    const authorize = async () => {
      const now = new Date();
      const row = await this.record(adId);
      const targets = await this.targetMaps(now);
      if (
        row.imageUrl !== imageUrl ||
        view(row, targets, now).visibility !== "visible" ||
        (!isHomeAdEntityTarget(row.targetKind) && row.targetId !== null)
      )
        throw new NotFoundException("广告图片当前不可公开访问");
    };
    await authorize();
    const buffer = await this.images.read(adId, imageId);
    // A replacement, withdrawal, elapsed schedule or target removal during storage I/O revokes this response.
    await authorize();
    return buffer;
  }

  async publicFeed(now = new Date()): Promise<PublicHomeAds> {
    const targets = await this.targetMaps(now);
    const groups = await Promise.all(
      HomeAdPlacement.options.map((placement) =>
        this.prisma.homeAdvertisement.findMany({
          where: {
            placement,
            status: "live",
            OR: [
              {
                targetKind: { in: ["none", "mall", "watermark", "membership"] },
                targetId: null,
              },
              ...(["pool", "artist", "merchant"] as const).map(
                (targetKind) => ({
                  targetKind,
                  targetId: { in: [...targets[targetKind].keys()] },
                }),
              ),
            ],
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            ],
          },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          take: 10,
        }),
      ),
    );
    const items = groups
      .flatMap((rows) =>
        rows
          .filter((row) => view(row, targets, now).visibility === "visible")
          .slice(0, 10),
      )
      .map((row) => ({
        id: row.id,
        title: row.title,
        subtitle: row.subtitle,
        imageUrl: row.imageUrl,
        placement: row.placement,
        sortOrder: row.sortOrder,
        targetKind: row.targetKind,
        targetId: row.targetId,
        endsAt: row.endsAt?.toISOString() ?? null,
      }));
    return { items, serverTime: now.toISOString() };
  }
}
