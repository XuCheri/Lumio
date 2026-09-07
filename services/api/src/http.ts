import { type INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/** 生产启动和真实 HTTP 回归共用路由、输入校验及跨域配置。 */
export function configureHttp(app: INestApplication): void {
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
}
