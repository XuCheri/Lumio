import "reflect-metadata";

import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

import { AppModule } from "./app.module";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableCors();

  // Swagger → OpenAPI:前端据此生成 client(见 README 契约约定)
  const config = new DocumentBuilder()
    .setTitle("Lumio API")
    .setDescription("光与水 后端接口")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  const doc = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, doc);

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  Logger.log(`🌊 Lumio API 已启动 http://localhost:${port}/api (文档 /api/docs)`, "Bootstrap");
}

void bootstrap();
