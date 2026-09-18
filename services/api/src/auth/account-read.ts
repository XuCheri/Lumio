import { UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

/** A repeatable snapshot joins account-owned records and revokes reads after account deletion. */
export async function accountRead<T>(
  prisma: PrismaService,
  userId: string,
  read: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  const requireUser = async (db: Pick<Prisma.TransactionClient, "user">) => {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });
    if (!user || user.deletedAt)
      throw new UnauthorizedException("用户不存在或已注销");
  };
  const result = await prisma.$transaction(
    async (tx) => {
      await requireUser(tx);
      return read(tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  // Deletion after the snapshot began must also revoke an already-started read.
  await requireUser(prisma);
  return result;
}
