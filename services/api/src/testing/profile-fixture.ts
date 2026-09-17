import { cleanupWatermarkProducts } from "./watermark-product-fixture";
import { randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { requireTestDatabaseUrl } from "./postgres";

/** 只在显式专用测试库创建账号，昵称更新通过真实 HTTP 验证。 */
export async function createProfileFixture(
  nickname = "资料测试旅人",
  diamonds = 0,
) {
  const prisma = new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
  const password = "ProfileTest2026!";
  try {
    const user = await prisma.user.create({
      data: {
        phone: `139${String(randomInt(100_000_000)).padStart(8, "0")}`,
        nickname,
        passwordHash: await bcrypt.hash(password, 12),
        wallet: { create: { diamonds } },
      },
    });
    return {
      user,
      password,
      readUser: () => prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
      async passwordMatches(candidate: string) {
        const current = await prisma.user.findUniqueOrThrow({
          where: { id: user.id },
        });
        return current.passwordHash
          ? bcrypt.compare(candidate, current.passwordHash)
          : false;
      },
      clearChallenges: (phones: string[]) =>
        prisma.otpChallenge.deleteMany({ where: { phone: { in: phones } } }),
      async cleanup() {
        try {
          const renderJobs = await prisma.watermarkRenderJob.findMany({
            where: { userId: user.id },
            select: { id: true },
          });
          await prisma.adminAuditLog.deleteMany({
            where: {
              action: { startsWith: "watermark-render." },
              targetId: { in: renderJobs.map((r) => r.id) },
            },
          });
          await prisma.watermarkRenderInput.deleteMany({
            where: { userId: user.id },
          });
          await prisma.watermarkRenderJob.deleteMany({
            where: { userId: user.id },
          });
          await cleanupWatermarkProducts(prisma, [user.id]);
          const reviews = await prisma.watermarkReview.findMany({
            where: { userId: user.id },
            select: { id: true },
          });
          await prisma.adminAuditLog.deleteMany({
            where: {
              action: { startsWith: "watermark-review." },
              targetId: { in: reviews.map((r) => r.id) },
            },
          });
          await prisma.watermarkReview.deleteMany({
            where: { userId: user.id },
          });
          await prisma.watermarkDraftMaterial.deleteMany({
            where: { userId: user.id },
          });
          await prisma.watermarkDraftRevision.deleteMany({
            where: { userId: user.id },
          });
          await prisma.watermarkDraft.deleteMany({
            where: { userId: user.id },
          });
          await prisma.watermarkMaterial.deleteMany({
            where: { userId: user.id },
          });
          await prisma.entitlement.deleteMany({ where: { userId: user.id } });
          await prisma.gachaDrawResult.deleteMany({
            where: { draw: { userId: user.id } },
          });
          await prisma.gachaDraw.deleteMany({ where: { userId: user.id } });
          await prisma.ledgerEntry.deleteMany({ where: { userId: user.id } });
          await prisma.profileAvatar.deleteMany({ where: { userId: user.id } });
          await prisma.userPoolFavorite.deleteMany({
            where: { userId: user.id },
          });
          await prisma.userPoolHistory.deleteMany({
            where: { userId: user.id },
          });
          await prisma.user.delete({ where: { id: user.id } });
        } finally {
          await prisma.$disconnect();
        }
      },
    };
  } catch (error) {
    await prisma.$disconnect();
    throw error;
  }
}
