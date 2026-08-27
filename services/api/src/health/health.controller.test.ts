import assert from "node:assert/strict";
import test from "node:test";

import { ServiceUnavailableException } from "@nestjs/common";

import { HealthController } from "./health.controller";

test("health is ok only when the database query succeeds", async () => {
  const prisma = { $queryRaw: async () => [{ value: 1 }] };
  const controller = new HealthController(prisma as never);

  const result = await controller.check();
  assert.equal(result.status, "ok");
  assert.equal(result.db, "up");
});

test("health returns a 503 exception when the database is unavailable", async () => {
  const prisma = {
    $queryRaw: async () => {
      throw new Error("database unavailable");
    },
  };
  const controller = new HealthController(prisma as never);

  await assert.rejects(
    () => controller.check(),
    (error: unknown) =>
      error instanceof ServiceUnavailableException &&
      error.getStatus() === 503 &&
      (error.getResponse() as { db?: string }).db === "down",
  );
});
