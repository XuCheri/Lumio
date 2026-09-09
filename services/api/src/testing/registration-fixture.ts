import { randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { requireTestDatabaseUrl } from "./postgres";

/** Synthetic phone slots for real registration journeys; never uses the app DATABASE_URL. */
export function createRegistrationFixture() {
  const prisma = new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
  const phones = Array.from(
    { length: 2 },
    () => `197${String(randomInt(100_000_000)).padStart(8, "0")}`,
  );
  return {
    phones,
    readUser: (phone: string) => prisma.user.findUnique({ where: { phone } }),
    async readAccount(phone: string) {
      return prisma.user.findUnique({
        where: { phone },
        include: { wallet: true, membership: true, refreshSessions: true },
      });
    },
    async cleanup() {
      try {
        await prisma.otpChallenge.deleteMany({
          where: { phone: { in: phones } },
        });
        await prisma.user.deleteMany({ where: { phone: { in: phones } } });
      } finally {
        await prisma.$disconnect();
      }
    },
  };
}
