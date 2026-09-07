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
