import "reflect-metadata";

import { Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";

import { AppModule } from "./app.module";
import { createOpenApiDocument } from "./openapi";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix("api");
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
      whitelist: true,
    }),
  );
  const allowedOrigins = (config.get<string>("CORS_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    credentials: true,
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  });
  app.enableShutdownHooks();

  // Swagger → OpenAPI:前端据此生成 client(见 README 契约约定)
  const production = config.get<string>("NODE_ENV") === "production";
  const swaggerEnabled =
    config.get<string>("ENABLE_SWAGGER") === "true" || !production;
  if (swaggerEnabled) {
    const doc = createOpenApiDocument(app);
    SwaggerModule.setup("api/docs", app, doc);
  }

  const port = Number(config.get<string>("PORT") ?? 3001);
  await app.listen(port);
  Logger.log(`🌊 Lumio API 已启动 http://localhost:${port}/api (文档 /api/docs)`, "Bootstrap");
}

void bootstrap();
