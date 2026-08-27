import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { PrismaService } from "../prisma/prisma.service";

/** 健康检查:进程存活 + 数据库连通。 */
@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOperation({ summary: "服务与数据库健康状态" })
  async check(): Promise<{ status: string; db: string; time: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: "ok", db: "up", time: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({
        status: "error",
        db: "down",
        time: new Date().toISOString(),
      });
    }
  }
}
