import { type INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ExpressAdapter } from "@nestjs/platform-express";

/** 生产启动和真实 HTTP 回归共用路由、输入校验及跨域配置。 */
export function configureHttp(app: INestApplication): void {
  const config = app.get(ConfigService);
  // Enable exactly one trusted HTTP proxy only on the loopback-bound deployment.
  // Never trust an arbitrary X-Forwarded-For chain sent by the public client.
  app
    .getHttpAdapter()
    .getInstance()
    .set(
      "trust proxy",
      config.get<string>("TRUST_PROXY_HOPS") === "1" ? 1 : false,
    );
  app.setGlobalPrefix("api");
  // Recipe JSON is bounded by its strict contract; image bytes use multipart separately.
  (app.getHttpAdapter() as ExpressAdapter).useBodyParser("json", false, {
    limit: "512kb",
  });
  (app.getHttpAdapter() as ExpressAdapter).useBodyParser("urlencoded", false, {
    limit: "64kb",
    extended: false,
    parameterLimit: 100,
  });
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
