import "reflect-metadata";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { AddressInfo } from "node:net";

import { Controller, Get, Module, UseGuards } from "@nestjs/common";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";

import { PrismaModule } from "../prisma/prisma.module";
import { CurrentUserId } from "./current-user.decorator";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { postgresIntegrationEnabled } from "../testing/postgres";

const RUN_POSTGRES_INTEGRATION = postgresIntegrationEnabled();
const ACCESS_SECRET = "guard-postgres-integration-access-secret";

@Controller("guard-probe")
@UseGuards(JwtAuthGuard)
class GuardProbeController {
  @Get()
  probe(@CurrentUserId() userId: string): { userId: string } {
    return { userId };
  }
}

@Module({
  imports: [PrismaModule, JwtModule.register({ secret: ACCESS_SECRET })],
  controllers: [GuardProbeController],
  providers: [JwtAuthGuard],
})
class GuardProbeModule {}

test(
  "PostgreSQL + HTTP: 账号软注销后旧 access token 立即返回 401",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async () => {
    const prisma = new PrismaClient();
    const user = await prisma.user.create({
      data: { nickname: `guard-integration-${randomUUID().slice(0, 8)}` },
    });
    const app = await NestFactory.create(GuardProbeModule, { logger: false });

    try {
      app.setGlobalPrefix("api");
      await app.listen(0, "127.0.0.1");
      const address = app.getHttpServer().address() as AddressInfo;
      const url = `http://127.0.0.1:${address.port}/api/guard-probe`;
      const token = app.get(JwtService).sign({ sub: user.id, typ: "access" });
      const headers = { authorization: `Bearer ${token}` };

      const before = await fetch(url, { headers });
      assert.equal(before.status, 200);
      assert.deepEqual(await before.json(), { userId: user.id });

      await prisma.user.update({
        where: { id: user.id },
        data: { deletedAt: new Date() },
      });

      const after = await fetch(url, { headers });
      assert.equal(after.status, 401);
    } finally {
      await app.close();
      await prisma.user.deleteMany({ where: { id: user.id } });
      await prisma.$disconnect();
    }
  },
);
