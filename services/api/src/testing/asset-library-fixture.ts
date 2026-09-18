import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import type { PoolDraftConfig, PoolDraftView } from "@lumio/shared";
import sharp from "sharp";
import { requireTestDatabaseUrl } from "./postgres";

type Request = (path: string, init?: RequestInit) => Promise<Response>;
export type AssetLibraryFixtureOptions = {
  userId: string;
  ownerRequest: Request;
  userRequest: Request;
  origin: string;
  itemCount?: number;
  /** Number of actual acquisitions of one item in publication v2. */
  repeatCopies?: number;
  /** Explicit synthetic expiry/use-limit states applied after real acquisition. */
  permissionScenarios?: boolean;
};

/** Synthetic accounts only. All publications, uploads and draws use real HTTP routes.
 * The caller owns account and disposable object-store cleanup; cleanup() removes
 * only this fixture's explicitly identified database records, including on failure.
 */
export async function createAssetLibraryFixture(
  prisma: PrismaClient,
  options: AssetLibraryFixtureOptions,
) {
  const database = new URL(
    requireTestDatabaseUrl(process.env.TEST_DATABASE_URL),
  );
  const [actual] = await prisma.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  assert.equal(actual?.name, decodeURIComponent(database.pathname.slice(1)));
  const itemCount = options.itemCount ?? 21;
  const repeatCopies = options.repeatCopies ?? 21;
  assert.ok(Number.isInteger(itemCount) && itemCount >= 1 && itemCount <= 30);
  assert.ok(
    Number.isInteger(repeatCopies) && repeatCopies >= 1 && repeatCopies <= 25,
  );
  const { ownerRequest, userRequest, origin, userId } = options;
  const initialWallet = await prisma.wallet.findUniqueOrThrow({
    where: { userId },
  });
  assert.equal(
    initialWallet.gachaTickets,
    0,
    "Prepare a test account with zero initial tickets",
  );
  assert.ok(initialWallet.diamonds >= (itemCount + repeatCopies) * 12);
  assert.equal(
    await prisma.gachaDraw.count({ where: { userId } }),
    0,
    "Use a new synthetic account for this fixture",
  );
  const title = `资产验证-${randomUUID().slice(0, 8)}`;
  const poolId = randomUUID(),
    merchantId = randomUUID();
  const artistIds = [randomUUID(), randomUUID()];
  const productIds = Array.from({ length: itemCount }, () => randomUUID());
  const ticketGrantId = randomUUID();
  const historical = {
    merchantName: `${title}原商家`,
    artistNames: [`${title}原画师甲`, `${title}原画师乙`],
    productTitles: productIds.map(
      (_, index) => `${title}作品${String(index + 1).padStart(2, "0")}`,
    ),
    poolTitle: title,
    themes: ["古风"],
  };
  const current = {
    merchantName: `${title}新商家名称`,
    artistNames: [`${title}新画师甲`, `${title}新画师乙`],
    poolTitle: `${title}新版`,
  };
  const ownedTargets = [poolId, merchantId, ...artistIds, ...productIds];
  const json = async <T>(
    request: Request,
    path: string,
    data?: object,
    method = "POST",
  ): Promise<T> => {
    const response = await request(
      path,
      data === undefined
        ? undefined
        : {
            method,
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(data),
          },
    );
    if (!response.ok)
      throw new Error(
        `Asset fixture ${path}: HTTP ${response.status}: ${await response.text()}`,
      );
    return response.json() as Promise<T>;
  };
  const owner = <T>(path: string, data?: object, method?: string) =>
    json<T>(ownerRequest, path, data, method);
  const path = `/admin/pool-drafts/${poolId}`;
  let draft: PoolDraftView;
  const versionIds: string[] = [];
  const cleanup = async () => {
    await prisma.$transaction(async (tx) => {
      // Filters include fixture pool/product IDs, never all records of an admin/user.
      const draws = await tx.gachaDraw.findMany({
        where: { userId, poolId },
        select: { id: true },
      });
      const drawIds = draws.map((draw) => draw.id);
      await tx.fileVariant.deleteMany({
        where: { productId: { in: productIds } },
      });
      await tx.entitlement.deleteMany({
        where: { userId, productId: { in: productIds } },
      });
      await tx.gachaDrawResult.deleteMany({
        where: { drawId: { in: drawIds } },
      });
      await tx.gachaDraw.deleteMany({
        where: { id: { in: drawIds }, userId, poolId },
      });
      await tx.owned.deleteMany({
        where: { userId, item: { version: { poolId } } },
      });
      await tx.userPoolProgress.deleteMany({ where: { userId, poolId } });
      await tx.userPoolHistory.deleteMany({ where: { userId, poolId } });
      await tx.userPoolFavorite.deleteMany({ where: { userId, poolId } });
      await tx.ledgerEntry.deleteMany({
        where: {
          userId,
          OR: [
            { referenceType: "gacha_draw", referenceId: { in: drawIds } },
            {
              referenceType: "asset_library_fixture",
              referenceId: ticketGrantId,
            },
          ],
        },
      });
      await tx.poolItem.deleteMany({ where: { version: { poolId } } });
      await tx.poolVersion.deleteMany({ where: { poolId } });
      await tx.pool.deleteMany({ where: { id: poolId } });
      await tx.poolDraft.deleteMany({ where: { id: poolId } });
      await tx.product.updateMany({
        where: { id: { in: productIds } },
        data: { currentUploadId: null },
      });
      await tx.artworkUpload.deleteMany({
        where: { productId: { in: productIds } },
      });
      await tx.product.deleteMany({ where: { id: { in: productIds } } });
      await tx.merchantArtist.deleteMany({
        where: { merchantId, artistId: { in: artistIds } },
      });
      await tx.artist.deleteMany({ where: { id: { in: artistIds } } });
      await tx.merchant.deleteMany({ where: { id: merchantId } });
      await tx.adminAuditLog.deleteMany({
        where: { targetId: { in: ownedTargets } },
      });
    });
  };
  try {
    await owner("/admin/merchants", {
      id: merchantId,
      displayName: historical.merchantName,
      bio: "",
      kind: "self_operated",
      status: "active",
    });
    for (const [index, artistId] of artistIds.entries()) {
      await owner("/admin/artists", {
        id: artistId,
        displayName: historical.artistNames[index],
        bio: "",
        status: "active",
      });
      await owner(
        `/admin/merchants/${merchantId}/artists/${artistId}`,
        { revision: 0, status: "linked" },
        "PUT",
      );
    }
    for (const [index, productId] of productIds.entries()) {
      await owner("/admin/artworks", {
        id: productId,
        title: historical.productTitles[index],
        category: "illustration",
        adminNotes: "",
      });
      await owner(
        `/admin/attribution/products/${productId}`,
        { revision: 1, artistIds },
        "PUT",
      );
      const bytes = await sharp({
        create: {
          width: 720,
          height: 840,
          channels: 4,
          background: {
            r: 25 + index * 5,
            g: 100 + index * 3,
            b: 170,
            alpha: 1,
          },
        },
      })
        .png()
        .toBuffer();
      const body = new FormData();
      body.append("requestId", randomUUID());
      body.append("revision", "0");
      body.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        `asset-${index}.png`,
      );
      const upload = await ownerRequest(`/admin/artworks/${productId}/media`, {
        method: "POST",
        headers: { origin },
        body,
      });
      assert.equal(upload.status, 201, await upload.clone().text());
    }
    const unit = Math.floor(10000 / itemCount);
    const config: PoolDraftConfig = {
      merchantId,
      tier: "standard",
      currency: "diamond",
      unitPriceAmount: 12,
      startsAt: null,
      endsAt: null,
      pityEvery: null,
      themes: historical.themes,
      items: productIds.map((productId, index) => ({
        productId,
        rarity: index === 0 ? "rare" : "normal",
        stock: 1,
        weightBps:
          index === itemCount - 1 ? 10000 - unit * (itemCount - 1) : unit,
      })),
      adminNotes: "",
    };
    draft = await owner<PoolDraftView>("/admin/pool-drafts", {
      id: poolId,
      title,
      config,
    });
    const publish = async () => {
      draft = await owner<PoolDraftView>(path + "/publish", {
        requestId: randomUUID(),
        draftRevision: draft.revision,
        poolRevision: draft.publication?.revision ?? 0,
      });
      versionIds.push(draft.publication!.versionId);
    };
    const save = async (next: PoolDraftConfig, nextTitle = title) => {
      draft = await owner<PoolDraftView>(
        path,
        {
          title: nextTitle,
          config: next,
          status: draft.status,
          revision: draft.revision,
        },
        "PUT",
      );
    };
    const draw = async (mode: "single" | "five" | "box") => {
      const idempotencyKey = randomUUID();
      const body = JSON.stringify({
        poolId,
        poolVersionId: draft.publication!.versionId,
        mode,
        idempotencyKey,
      });
      // Respect the real shared-IP draw limit across browser journeys. Never
      // disable the guard, rotate identities or replay an uncertain purchase.
      for (let attempt = 0; ; attempt++) {
        const response = await userRequest("/gacha/draw", {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body,
        });
        if (response.status === 429 && attempt < 2) {
          const seconds = Number(response.headers.get("retry-after") ?? "60");
          assert.ok(Number.isFinite(seconds) && seconds >= 0 && seconds <= 60);
          await new Promise((resolve) =>
            setTimeout(resolve, (seconds + 0.1) * 1000),
          );
          continue;
        }
        assert.equal(response.status, 201, await response.clone().text());
        break;
      }
      return prisma.gachaDraw.findUniqueOrThrow({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        include: { results: true },
      });
    };
    await publish();
    await draw("box");
    await save({
      ...config,
      items: [
        {
          productId: productIds[0]!,
          rarity: "rare",
          stock: repeatCopies + 5,
          weightBps: 10000,
        },
      ],
    });
    await publish();
    let remaining = repeatCopies;
    while (remaining >= 5) {
      await draw("five");
      remaining -= 5;
    }
    while (remaining-- > 0) await draw("single");
    // These names are mutable, unlike the snapshots stored in v1/v2 and their draws.
    await owner(
      `/admin/merchants/${merchantId}`,
      {
        revision: 1,
        displayName: current.merchantName,
        bio: "",
        kind: "self_operated",
        status: "active",
      },
      "PUT",
    );
    for (const [index, artistId] of artistIds.entries()) {
      await owner(
        `/admin/artists/${artistId}`,
        {
          revision: 1,
          displayName: current.artistNames[index],
          bio: "",
          status: "active",
        },
        "PUT",
      );
    }
    // Explicit test funding, with a matching ledger record. Actual ticket use goes through draw().
    await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.update({
        where: { userId },
        data: { gachaTickets: { increment: 2 } },
      });
      await tx.ledgerEntry.create({
        data: {
          userId,
          kind: "buyer_top_up",
          title: "资产测试专用扭蛋券",
          diamonds: 0,
          tickets: 2,
          balanceDiamonds: wallet.diamonds,
          balanceTickets: wallet.gachaTickets,
          referenceType: "asset_library_fixture",
          referenceId: ticketGrantId,
          idempotencyKey: ticketGrantId,
        },
      });
    });
    await save(
      {
        ...draft.config,
        currency: "gacha_ticket",
        unitPriceAmount: 1,
        themes: ["日系"],
        items: [
          {
            productId: productIds[0]!,
            rarity: "normal",
            stock: 5,
            weightBps: 10000,
          },
        ],
      },
      current.poolTitle,
    );
    await publish();
    const ticketDraw = await draw("single");
    assert.equal(ticketDraw.chargedDiamonds, 0);
    assert.equal(ticketDraw.chargedTickets, 1);
    draft = await owner<PoolDraftView>(
      path + "/availability",
      { poolRevision: draft.publication!.revision, status: "ended" },
      "PUT",
    );
    const assets = await prisma.owned.findMany({
      where: { userId, item: { version: { poolId } } },
      include: { item: true },
      orderBy: { id: "desc" },
    });
    const rightsWhere = { userId, productId: { in: productIds } };
    let expiredEntitlementId: string | null = null;
    let exhaustedEntitlementId: string | null = null;
    if (options.permissionScenarios) {
      const scenarioRights = await prisma.entitlement.findMany({
        where: rightsWhere,
        orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
        take: 2,
      });
      assert.equal(scenarioRights.length, 2);
      expiredEntitlementId = scenarioRights[0]!.id;
      exhaustedEntitlementId = scenarioRights[1]!.id;
      await prisma.entitlement.update({
        where: { id: expiredEntitlementId },
        data: { expiresAt: new Date("2000-01-01T00:00:00.000Z") },
      });
      await prisma.entitlement.update({
        where: { id: exhaustedEntitlementId },
        data: { kind: "credit_pack", remainingUses: 0 },
      });
    }
    const entitlements = await prisma.entitlement.findMany({
      where: { userId, productId: { in: productIds } },
      orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
    });
    const draws = await prisma.gachaDraw.findMany({
      where: { userId, poolId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const previews = [];
    for (const asset of assets) {
      const url = `/api/catalog/items/${asset.itemId}/preview`;
      const response = await userRequest(url.slice(4));
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type") ?? "", /image\/webp/);
      const previewBytes = Buffer.from(await response.arrayBuffer());
      const pixels = await sharp(previewBytes).stats();
      assert.ok(
        pixels.channels
          .slice(0, 3)
          .some((channel) => channel.max - channel.min > 15),
        "Published preview must contain visible watermark pixels over the uniform fixture source",
      );
      previews.push({
        itemId: asset.itemId,
        url,
        sha256: createHash("sha256").update(previewBytes).digest("hex"),
      });
    }
    const primaryAssetId = assets.find(
      (asset) => asset.item.versionId === versionIds[1],
    )!.id;
    const historicalAssetId = assets.find(
      (asset) =>
        asset.item.versionId === versionIds[0] &&
        asset.item.productId === productIds[0],
    )!.id;
    const ticketAssetId = assets.find(
      (asset) => asset.item.versionId === versionIds[2],
    )!.id;
    return {
      poolId,
      title,
      merchantId,
      artistIds,
      productIds,
      versionIds,
      historical,
      current,
      assets,
      entitlements,
      draws,
      assetIds: assets.map((asset) => asset.id),
      entitlementIds: entitlements.map((entitlement) => entitlement.id),
      drawIds: draws.map((draw) => draw.id),
      primaryAssetId,
      historicalAssetId,
      ticketAssetId,
      expiredEntitlementId,
      exhaustedEntitlementId,
      previews,
      expectedStats: {
        uniqueItems: itemCount + 2,
        totalCopies: itemCount + repeatCopies + 1,
        duplicateCopies: repeatCopies - 1,
        entitlementCount: itemCount + repeatCopies + 1,
        drawCount: draws.length,
      },
      async drawAgain() {
        if (draft.publication!.status !== "live") {
          draft = await owner<PoolDraftView>(
            path + "/availability",
            { poolRevision: draft.publication!.revision, status: "live" },
            "PUT",
          );
        }
        return draw("single");
      },
      cleanup,
    };
  } catch (error) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Asset fixture creation and cleanup failed",
      );
    }
    throw error;
  }
}
