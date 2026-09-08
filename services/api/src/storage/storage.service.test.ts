import assert from "node:assert/strict";
import test from "node:test";

import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "./storage.service";

function config(values: Record<string, string | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as ConfigService;
}

test("对象存储预检只列出缺失变量名", () => {
  const service = new StorageService(
    config({ S3_ENDPOINT: "http://127.0.0.1:9", S3_BUCKET: "test" }),
    {} as PrismaService,
  );
  assert.deepEqual(service.missingStorageKeys(), [
    "S3_ACCESS_KEY",
    "S3_SECRET_KEY",
  ]);
});
