import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  ArtistCredit,
  CatalogMerchant,
  PoolPublication,
  AssetLibraryQuery,
  AssetLibraryPageQuery,
  AssetLibraryPage,
  AssetLibraryDetail,
  EntitlementLibraryItem,
  EntitlementLibraryPage,
  DrawLibraryItem,
  DrawLibraryPage,
  type AssetLibraryItem,
  type HistoricalAssetPool,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { accountRead } from "../auth/account-read";
import { itemPublication, previewPath } from "../catalog/publication";

const versionSelect = {
  id: true,
  poolId: true,
  version: true,
  publication: true,
  pool: { select: { sourceDraftId: true } },
} satisfies Prisma.PoolVersionSelect;
const itemSelect = {
  id: true,
  productId: true,
  versionId: true,
  artworkUploadId: true,
  publication: true,
} satisfies Prisma.PoolItemSelect;
const entitlementInclude = {
  sourceDrawResult: {
    include: {
      item: { select: itemSelect },
      draw: { include: { poolVersion: { select: versionSelect } } },
    },
  },
} satisfies Prisma.EntitlementInclude;
type Entitlement = Prisma.EntitlementGetPayload<{
  include: typeof entitlementInclude;
}>;
const drawInclude = {
  poolVersion: { select: versionSelect },
  results: {
    orderBy: { position: "asc" as const },
    include: {
      item: { select: itemSelect },
      entitlement: { select: { id: true, userId: true, productId: true } },
    },
  },
} satisfies Prisma.GachaDrawInclude;
type Draw = Prisma.GachaDrawGetPayload<{ include: typeof drawInclude }>;
type Version = Prisma.PoolVersionGetPayload<{ select: typeof versionSelect }>;
type HistoricalOwned = {
  id: string;
  itemId: string;
  productId: string | null;
  count: number;
  acquiredAt: Date;
  itemPublication: Prisma.JsonValue | null;
  artworkUploadId: string | null;
  poolId: string;
  versionId: string;
  version: number;
  poolPublication: Prisma.JsonValue | null;
  sourceDraftId: string | null;
  resultId: string | null;
  nameSnapshot: string | null;
  raritySnapshot: "normal" | "rare" | "hidden" | null;
  artistsSnapshot: Prisma.JsonValue | null;
  merchantSnapshot: Prisma.JsonValue | null;
};
function pageQuery(value: unknown) {
  const parsed = AssetLibraryPageQuery.safeParse(value);
  if (!parsed.success) throw new BadRequestException("分页参数无效");
  return parsed.data;
}
function artists(value: unknown) {
  const result = ArtistCredit.array().safeParse(value);
  return result.success ? result.data : [];
}
function merchant(value: unknown) {
  const result = CatalogMerchant.safeParse(value);
  return result.success ? result.data : null;
}
function pool(
  version: Pick<Version, "id" | "poolId" | "version" | "publication">,
  savedMerchant?: unknown,
): HistoricalAssetPool {
  const parsed = PoolPublication.safeParse(version.publication);
  return {
    id: version.poolId,
    versionId: version.id,
    version: version.version,
    title: parsed.success ? parsed.data.title : null,
    themes: parsed.success ? parsed.data.themes : [],
    merchant:
      merchant(savedMerchant) ?? (parsed.success ? parsed.data.merchant : null),
  };
}
function preview(
  item: {
    id: string;
    versionId: string;
    productId: string | null;
    artworkUploadId: string | null;
    publication: unknown;
  },
  version: Version,
) {
  return item.versionId === version.id &&
    version.pool.sourceDraftId &&
    itemPublication(item) &&
    PoolPublication.safeParse(version.publication).success
    ? previewPath(item.id)
    : null;
}
function ownedView(row: HistoricalOwned): AssetLibraryItem {
  const published = itemPublication({
    productId: row.productId,
    artworkUploadId: row.artworkUploadId,
    publication: row.itemPublication,
  });
  const historicalPool = pool(
    {
      id: row.versionId,
      poolId: row.poolId,
      version: row.version,
      publication: row.poolPublication,
    },
    row.merchantSnapshot,
  );
  return {
    id: row.id,
    itemId: row.itemId,
    productId: row.productId,
    count: row.count,
    latestAcquiredAt: row.acquiredAt.toISOString(),
    item: {
      title: row.nameSnapshot ?? published?.title ?? null,
      rarity: row.raritySnapshot,
      artists: row.resultId
        ? artists(row.artistsSnapshot)
        : (published?.artists ?? []),
      previewUrl:
        row.sourceDraftId &&
        published &&
        PoolPublication.safeParse(row.poolPublication).success
          ? previewPath(row.itemId)
          : null,
    },
    pool: historicalPool,
    historyIncomplete:
      !row.nameSnapshot || !historicalPool.title || !row.resultId,
  };
}
function permission(
  row: Pick<Entitlement, "status" | "kind" | "remainingUses" | "expiresAt">,
  sourceValid: boolean,
  now: Date,
) {
  if (!sourceValid)
    return {
      permissionState: "invalid" as const,
      unavailableReason: "权益来源记录不一致",
    };
  if (row.status === "expired" || (row.expiresAt && row.expiresAt <= now))
    return {
      permissionState: "expired" as const,
      unavailableReason: "权益已到期",
    };
  if (row.remainingUses !== null && row.remainingUses <= 0)
    return {
      permissionState: "exhausted" as const,
      unavailableReason: "保存的可用次数已耗尽",
    };
  if (
    !["verified", "downloadable", "downloaded"].includes(row.status) ||
    (row.kind === "membership_included" && !row.expiresAt) ||
    (row.kind === "credit_pack" && row.remainingUses === null)
  )
    return {
      permissionState: "invalid" as const,
      unavailableReason: "权益条件未完整保存",
    };
  return { permissionState: "valid" as const, unavailableReason: null };
}
const keyset = (row: { id: string; acquiredAt: Date }) => ({
  OR: [
    { acquiredAt: { lt: row.acquiredAt } },
    { acquiredAt: row.acquiredAt, id: { lt: row.id } },
  ],
});

@Injectable()
export class AssetLibraryService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  /** Only one saved result of this account is used; mutable catalogue fields are never a fallback. */
  private ownedCte(userId: string) {
    return Prisma.sql`WITH owned_snapshot AS (
      SELECT o.id, o."itemId", o.count, o."acquiredAt", i."productId", i."artworkUploadId", i.publication AS "itemPublication",
        v.id AS "versionId", v."poolId", v.version, v.publication AS "poolPublication", p."sourceDraftId",
        r.id AS "resultId", r."nameSnapshot", r."raritySnapshot", r."artistsSnapshot", r."merchantSnapshot"
      FROM "Owned" o JOIN "PoolItem" i ON i.id=o."itemId"
      JOIN "PoolVersion" v ON v.id=i."versionId" JOIN "Pool" p ON p.id=v."poolId"
      LEFT JOIN LATERAL (
        SELECT result.id, result."nameSnapshot", result."raritySnapshot", result."artistsSnapshot", d."merchantSnapshot"
        FROM "GachaDrawResult" result JOIN "GachaDraw" d ON d.id=result."drawId"
        WHERE result."itemId"=o."itemId" AND d."userId"=o."userId" AND d."poolVersionId"=v.id
        ORDER BY d."createdAt", d.id, result.position LIMIT 1
      ) r ON true WHERE o."userId"=${userId}
    )`;
  }
  private async ownedRecord(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    const [row] = await tx.$queryRaw<
      HistoricalOwned[]
    >`${this.ownedCte(userId)} SELECT * FROM owned_snapshot WHERE id=${id}`;
    if (!row) throw new NotFoundException("作品记录不存在");
    return row;
  }
  async assets(userId: string, value: unknown) {
    const parsed = AssetLibraryQuery.safeParse(value);
    if (!parsed.success) throw new BadRequestException("作品筛选参数无效");
    const q = parsed.data;
    return accountRead(this.prisma, userId, async (tx) => {
      if (
        q.cursor &&
        !(await tx.owned.findFirst({
          where: { id: q.cursor, userId },
          select: { id: true },
        }))
      )
        throw new BadRequestException("分页游标无效");
      const clauses = [Prisma.sql`true`];
      if (q.q)
        clauses.push(
          Prisma.sql`POSITION(LOWER(${q.q}) IN LOWER(COALESCE("nameSnapshot", "itemPublication"->>'title', '') || ' ' || COALESCE("poolPublication"->>'title',''))) > 0`,
        );
      if (q.rarity)
        clauses.push(Prisma.sql`"raritySnapshot"::text=${q.rarity}`);
      if (q.theme)
        clauses.push(Prisma.sql`("poolPublication"->'themes') ? ${q.theme}`);
      if (q.merchantId)
        clauses.push(
          Prisma.sql`COALESCE("merchantSnapshot"->>'id', "poolPublication"->'merchant'->>'id')=${q.merchantId}`,
        );
      const where = Prisma.join(clauses, " AND ");
      const rows = await tx.$queryRaw<
        HistoricalOwned[]
      >`${this.ownedCte(userId)} SELECT * FROM owned_snapshot WHERE ${where} ${q.cursor ? Prisma.sql`AND id < ${q.cursor}` : Prisma.empty} ORDER BY id DESC LIMIT ${q.limit + 1}`;
      const [total] = await tx.$queryRaw<
        { total: bigint }[]
      >`${this.ownedCte(userId)} SELECT COUNT(*) AS total FROM owned_snapshot WHERE ${where}`;
      const [totals] = await tx.$queryRaw<
        { uniqueItems: bigint; totalCopies: bigint; duplicateCopies: bigint }[]
      >`SELECT COUNT(*) AS "uniqueItems", COALESCE(SUM(count),0)::bigint AS "totalCopies", COALESCE(SUM(GREATEST(count-1,0)),0)::bigint AS "duplicateCopies" FROM "Owned" WHERE "userId"=${userId}`;
      const facets = await tx.$queryRaw<
        { themes: Prisma.JsonValue; merchant: Prisma.JsonValue }[]
      >`${this.ownedCte(userId)} SELECT DISTINCT "poolPublication"->'themes' AS themes, COALESCE(NULLIF("merchantSnapshot",'null'::jsonb),"poolPublication"->'merchant') AS merchant FROM owned_snapshot`;
      const themes = new Set<string>(),
        merchants = new Map<string, NonNullable<ReturnType<typeof merchant>>>();
      for (const row of facets) {
        if (Array.isArray(row.themes))
          for (const theme of row.themes)
            if (typeof theme === "string") themes.add(theme);
        const m = merchant(row.merchant);
        // One stable filter value per saved merchant id, even across historical renames.
        if (
          m &&
          (!merchants.has(m.id) ||
            m.displayName < merchants.get(m.id)!.displayName)
        )
          merchants.set(m.id, m);
      }
      const visible = rows.slice(0, q.limit);
      return AssetLibraryPage.parse({
        items: visible.map(ownedView),
        nextCursor: rows.length > q.limit ? visible.at(-1)!.id : null,
        total: Number(total!.total),
        stats: {
          uniqueItems: Number(totals!.uniqueItems),
          totalCopies: Number(totals!.totalCopies),
          duplicateCopies: Number(totals!.duplicateCopies),
          entitlementCount: await tx.entitlement.count({ where: { userId } }),
          drawCount: await tx.gachaDraw.count({ where: { userId } }),
        },
        filters: {
          themes: [...themes].sort(),
          merchants: [...merchants.values()].sort(
            (a, b) =>
              a.displayName.localeCompare(b.displayName) ||
              a.id.localeCompare(b.id),
          ),
        },
      });
    });
  }
  async asset(userId: string, id: string, value: unknown) {
    const q = pageQuery(value);
    return accountRead(this.prisma, userId, async (tx) => {
      const row = await this.ownedRecord(tx, userId, id);
      const scope: Prisma.EntitlementWhereInput = row.productId
        ? {
            userId,
            productId: row.productId,
            sourceDrawResult: {
              itemId: row.itemId,
              draw: { userId, poolVersionId: row.versionId },
            },
          }
        : { userId, id: "" };
      return AssetLibraryDetail.parse({
        asset: ownedView(row),
        entitlements: await this.entitlementPage(tx, userId, q, scope),
      });
    });
  }
  async entitlements(userId: string, value: unknown) {
    const q = pageQuery(value);
    return accountRead(this.prisma, userId, (tx) =>
      this.entitlementPage(tx, userId, q, { userId }),
    );
  }
  private async entitlementPage(
    tx: Prisma.TransactionClient,
    userId: string,
    q: AssetLibraryPageQuery,
    scope: Prisma.EntitlementWhereInput,
  ) {
    const anchor = q.cursor
      ? await tx.entitlement.findFirst({
          where: { AND: [scope, { id: q.cursor }] },
          select: { id: true, acquiredAt: true },
        })
      : null;
    if (q.cursor && !anchor) throw new BadRequestException("分页游标无效");
    const rows = await tx.entitlement.findMany({
      where: { AND: [scope, ...(anchor ? [keyset(anchor)] : [])] },
      include: entitlementInclude,
      orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
    });
    const items = await this.entitlementViews(
      tx,
      userId,
      rows.slice(0, q.limit),
    );
    return EntitlementLibraryPage.parse({
      items,
      nextCursor: rows.length > q.limit ? items.at(-1)!.id : null,
      total: await tx.entitlement.count({ where: scope }),
    });
  }
  async entitlement(userId: string, id: string) {
    return accountRead(this.prisma, userId, async (tx) => {
      const row = await tx.entitlement.findFirst({
        where: { id, userId },
        include: entitlementInclude,
      });
      if (!row) throw new NotFoundException("权益记录不存在");
      return (await this.entitlementViews(tx, userId, [row]))[0]!;
    });
  }
  private async entitlementViews(
    tx: Prisma.TransactionClient,
    userId: string,
    rows: Entitlement[],
  ) {
    const sourceIds = rows.flatMap((r) =>
      r.sourceDrawResult ? [r.sourceDrawResult.itemId] : [],
    );
    const owned = await tx.owned.findMany({
      where: { userId, itemId: { in: sourceIds } },
      select: { id: true, itemId: true },
    });
    const byItem = new Map(owned.map((r) => [r.itemId, r.id])),
      now = new Date();
    return rows.map((row) => {
      const result = row.sourceDrawResult;
      const validSource =
        !row.sourceDrawResultId ||
        (!!result &&
          result.draw.userId === userId &&
          result.item.productId === row.productId &&
          result.item.versionId === result.draw.poolVersionId);
      const source =
        result && validSource
          ? {
              drawId: result.drawId,
              resultId: result.id,
              itemId: result.itemId,
              assetId: byItem.get(result.itemId) ?? null,
              pool: pool(
                result.draw.poolVersion,
                row.merchantSnapshot ?? result.draw.merchantSnapshot,
              ),
            }
          : null;
      return EntitlementLibraryItem.parse({
        id: row.id,
        productId: row.productId,
        title: row.title,
        deliveryType: row.deliveryType,
        license: row.license,
        status: row.status,
        kind: row.kind,
        remainingUses: row.remainingUses,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        acquiredAt: row.acquiredAt.toISOString(),
        ...permission(row, validSource, now),
        traceId: row.traceId,
        artists: artists(row.artistsSnapshot),
        merchant: merchant(row.merchantSnapshot),
        previewUrl: source
          ? preview(result!.item, result!.draw.poolVersion)
          : null,
        sourceState: !row.sourceDrawResultId
          ? "unrecorded"
          : source
            ? "recorded"
            : "inconsistent",
        source,
      });
    });
  }
  async draws(userId: string, value: unknown) {
    const q = pageQuery(value);
    return accountRead(this.prisma, userId, async (tx) => {
      const anchor = q.cursor
        ? await tx.gachaDraw.findFirst({
            where: { id: q.cursor, userId },
            select: { id: true, createdAt: true },
          })
        : null;
      if (q.cursor && !anchor) throw new BadRequestException("分页游标无效");
      const rows = await tx.gachaDraw.findMany({
        where: {
          userId,
          ...(anchor
            ? {
                OR: [
                  { createdAt: { lt: anchor.createdAt } },
                  { createdAt: anchor.createdAt, id: { lt: anchor.id } },
                ],
              }
            : {}),
        },
        include: drawInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: q.limit + 1,
      });
      const items = await this.drawViews(tx, userId, rows.slice(0, q.limit));
      return DrawLibraryPage.parse({
        items,
        nextCursor: rows.length > q.limit ? items.at(-1)!.id : null,
        total: await tx.gachaDraw.count({ where: { userId } }),
      });
    });
  }
  async draw(userId: string, id: string) {
    return accountRead(this.prisma, userId, async (tx) => {
      const row = await tx.gachaDraw.findFirst({
        where: { id, userId },
        include: drawInclude,
      });
      if (!row) throw new NotFoundException("抽取记录不存在");
      return (await this.drawViews(tx, userId, [row]))[0]!;
    });
  }
  private async drawViews(
    tx: Prisma.TransactionClient,
    userId: string,
    rows: Draw[],
  ) {
    const owned = await tx.owned.findMany({
      where: {
        userId,
        itemId: { in: rows.flatMap((r) => r.results.map((i) => i.itemId)) },
      },
      select: { id: true, itemId: true },
    });
    const byItem = new Map(owned.map((r) => [r.itemId, r.id]));
    return rows.map((row) =>
      DrawLibraryItem.parse({
        id: row.id,
        pool: pool(row.poolVersion, row.merchantSnapshot),
        mode: row.mode,
        quantity: row.quantity,
        chargedDiamonds: row.chargedDiamonds,
        chargedTickets: row.chargedTickets,
        walletAfterDiamonds: row.walletAfterDiamonds,
        walletAfterTickets: row.walletAfterTickets,
        createdAt: row.createdAt.toISOString(),
        results: row.results.map((r) => ({
          id: r.id,
          position: r.position,
          itemId: r.itemId,
          title: r.nameSnapshot,
          rarity: r.raritySnapshot,
          artists: artists(r.artistsSnapshot),
          previewUrl: preview(r.item, row.poolVersion),
          duplicate: r.duplicate,
          assetId:
            r.item.versionId === row.poolVersionId
              ? (byItem.get(r.itemId) ?? null)
              : null,
          entitlementId:
            r.item.versionId === row.poolVersionId &&
            r.entitlement?.userId === userId &&
            r.entitlement.productId === r.item.productId
              ? r.entitlement.id
              : null,
        })),
      }),
    );
  }
}
