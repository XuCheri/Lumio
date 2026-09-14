import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

// 仅测试夹具使用；正式账号必须通过 admin:bootstrap 创建。
export const ADMIN_TEST_PASSWORD = "LumioAdminTest2026!";
export async function createAdminFixture(
  prisma: PrismaClient,
  suffix: string = randomUUID(),
) {
  const ids: string[] = [];
  const cleanup = async () => {
    const draftLogs = await prisma.adminAuditLog.findMany({
      where: { actorId: { in: ids }, action: "pool-draft.create" },
      select: { targetId: true },
    });
    const draftIds = draftLogs.flatMap((log) =>
      log.targetId ? [log.targetId] : [],
    );
    const published = await prisma.pool.findMany({
      where: { sourceDraftId: { in: draftIds } },
      select: { id: true },
    });
    await prisma.pool.deleteMany({
      where: { id: { in: published.map((p) => p.id) } },
    });
    await prisma.poolDraft.deleteMany({
      where: {
        id: {
          in: draftLogs.flatMap((log) => (log.targetId ? [log.targetId] : [])),
        },
      },
    });
    const adLogs = await prisma.adminAuditLog.findMany({
      where: { actorId: { in: ids }, action: "home-ad.create" },
      select: { targetId: true },
    });
    await prisma.homeAdvertisement.deleteMany({
      where: {
        id: {
          in: adLogs.flatMap((log) => (log.targetId ? [log.targetId] : [])),
        },
      },
    });
    // Uploads may belong to an unsaved advertisement; scope cleanup to accounts
    // created by this fixture rather than the advertisement audit log.
    await prisma.homeAdImage.deleteMany({
      where: { actorId: { in: ids } },
    });
    const artworkLogs = await prisma.adminAuditLog.findMany({
      where: { actorId: { in: ids }, action: "artwork.create" },
      select: { targetId: true },
    });
    const artworkIds = artworkLogs.flatMap((log) =>
      log.targetId ? [log.targetId] : [],
    );
    await prisma.product.updateMany({
      where: { id: { in: artworkIds } },
      data: { currentUploadId: null },
    });
    await prisma.fileVariant.deleteMany({
      where: { productId: { in: artworkIds } },
    });
    await prisma.artworkUpload.deleteMany({
      where: { productId: { in: artworkIds } },
    });
    await prisma.product.deleteMany({
      where: {
        id: {
          in: artworkLogs.flatMap((log) =>
            log.targetId ? [log.targetId] : [],
          ),
        },
      },
    });
    const profiles = await prisma.adminAuditLog.findMany({
      where: {
        actorId: { in: ids },
        action: { in: ["merchant.create", "artist.create"] },
      },
      select: { targetId: true },
    });
    const profileIds = profiles.flatMap((log) =>
      log.targetId ? [log.targetId] : [],
    );
    await prisma.merchantArtist.deleteMany({
      where: {
        OR: [
          { merchantId: { in: profileIds } },
          { artistId: { in: profileIds } },
        ],
      },
    });
    await prisma.merchant.deleteMany({ where: { id: { in: profileIds } } });
    await prisma.artist.deleteMany({ where: { id: { in: profileIds } } });
    await prisma.adminAuditLog.deleteMany({
      where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] },
    });
    await prisma.adminAccount.deleteMany({ where: { id: { in: ids } } });
  };
  try {
    const passwordHash = await bcrypt.hash(ADMIN_TEST_PASSWORD, 12);
    const create = async (role: "owner" | "viewer") => {
      const account = await prisma.adminAccount.create({
        data: {
          username: `${suffix}-${role}`,
          displayName: role === "owner" ? "测试所有者" : "测试只读员",
          passwordHash,
          role,
        },
      });
      ids.push(account.id);
      return account;
    };
    return {
      owner: await create("owner"),
      viewer: await create("viewer"),
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
