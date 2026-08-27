import "reflect-metadata";

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { NestFactory } from "@nestjs/core";

import { AppModule } from "../app.module";
import { createOpenApiDocument } from "../openapi";

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix("api");

  const output = resolve(
    __dirname,
    "../../../../packages/shared/openapi/lumio-api.json",
  );
  const document = createOpenApiDocument(app);

  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  await app.close();
}

void exportOpenApi();
