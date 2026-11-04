import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { Controller, Get, Module, Req } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import { configureHttp } from "./http";

@Controller("ip-probe")
class IpProbeController {
  @Get()
  read(@Req() req: Request) {
    return { ip: req.ip };
  }
}

for (const hops of ["0", "1"]) {
  test(`HTTP client IP honors only configured proxy hop count ${hops}`, async () => {
    @Module({
      controllers: [IpProbeController],
      providers: [
        {
          provide: ConfigService,
          useValue: new ConfigService({ TRUST_PROXY_HOPS: hops }),
        },
      ],
    })
    class ProbeModule {}
    const app = await NestFactory.create(ProbeModule, { logger: false });
    configureHttp(app);
    try {
      await app.listen(0, "127.0.0.1");
      const response = await fetch(`${await app.getUrl()}/api/ip-probe`, {
        headers: { "X-Forwarded-For": "198.51.100.99, 192.0.2.24" },
      });
      assert.equal(response.status, 200);
      const { ip } = (await response.json()) as { ip: string };
      assert.equal(ip, hops === "1" ? "192.0.2.24" : "127.0.0.1");
    } finally {
      await app.close();
    }
  });
}
