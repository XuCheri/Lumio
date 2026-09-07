import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AdminLoginInput } from "@lumio/shared";
import { AppModule } from "../app.module";
import { AdminService } from "../admin/admin.service";

async function main() {
  const input = AdminLoginInput.parse({
    username: process.env.ADMIN_BOOTSTRAP_USERNAME,
    password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
  });
  const displayName = process.env.ADMIN_BOOTSTRAP_NAME?.trim() || "平台所有者";
  if (displayName.length > 64) throw new Error("显示名称不能超过 64 个字符");
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const owner = await app
      .get(AdminService)
      .bootstrapOwner(input, displayName);
    console.log(`后台所有者已创建：${owner.username}。未输出密码或会话令牌。`);
  } finally {
    await app.close();
  }
}
main().catch(() => {
  console.error(
    "后台初始化失败：请检查环境配置、专用初始化凭证、数据库迁移以及是否已有后台账号。",
  );
  process.exitCode = 1;
});
