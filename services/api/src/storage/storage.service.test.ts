import assert from "node:assert/strict";
import test from "node:test";

import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "./storage.service";

function config(values: Record<string, string | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as ConfigService;
}

test("对象存储密钥缺失时拒绝签名并列出变量名", async () => {
  const service = new StorageService(
    config({}),
    {} as PrismaService,
  );
  await assert.rejects(
    () => service.signEntitlementDownload("user-1", "ent-1"),
    /S3_ACCESS_KEY/,
  );
});
