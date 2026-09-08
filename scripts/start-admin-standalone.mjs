import { cpSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// Next standalone 不自动复制静态资源，本地功能测试沿用镜像中的产物布局。
const app = fileURLToPath(new URL("../apps/admin", import.meta.url));
const standalone = resolve(app, ".next/standalone/apps/admin");
mkdirSync(resolve(standalone, ".next"), { recursive: true });
cpSync(resolve(app, ".next/static"), resolve(standalone, ".next/static"), {
  recursive: true,
});
if (existsSync(resolve(app, "public")))
  cpSync(resolve(app, "public"), resolve(standalone, "public"), {
    recursive: true,
  });
const child = spawn(process.execPath, [resolve(standalone, "server.js")], {
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: process.env.PORT || "3002",
    HOSTNAME: process.env.HOSTNAME || "127.0.0.1",
  },
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => child.kill(signal));
child.once("error", () => {
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGTERM" ? 0 : 1);
});
