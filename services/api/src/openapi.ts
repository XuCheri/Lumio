import type { INestApplication } from "@nestjs/common";
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from "@nestjs/swagger";

/**
 * OpenAPI 契约的唯一生成入口。
 * 运行时 Swagger 与提交到 packages/shared/openapi 的契约快照都复用这里。
 */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Lumio API")
    .setDescription("光与水后端接口")
    .setVersion("0.1.0")
    .addBearerAuth()
    .addCookieAuth(
      "lumio_admin_session",
      { type: "apiKey", in: "cookie" },
      "adminSession",
    )
    .build();

  return SwaggerModule.createDocument(app, config);
}
