import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { postgresIntegrationEnabled } from "./postgres";

export const TEST_RENDER_WORKER_KEY =
  "lumio-render-worker-integration-key-only";
/** Only synthetic isolated environments may launch a test renderer. No API/DB/storage credentials are inherited. */
export async function startTestRenderWorker(origin: string) {
  if (!postgresIntegrationEnabled())
    throw new Error("测试 Worker 只允许专用测试环境");
  const child = spawn(
    process.execPath,
    [resolve(__dirname, "../../../worker/dist/main.js")],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
        NODE_ENV: "test",
        WATERMARK_API_ORIGIN: origin,
        WATERMARK_WORKER_TOKEN: TEST_RENDER_WORKER_KEY,
      },
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr.on("data", () => undefined);
  let failed = false;
  const ended = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.once("error", () => {
      failed = true;
      resolve();
    });
  });
  const cleanup = async () => {
    if (failed || !child.pid || child.exitCode !== null || child.signalCode)
      return;
    child.kill("SIGTERM");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 10000);
    try {
      await ended;
    } finally {
      clearTimeout(timeout);
    }
  };
  try {
    const deadline = Date.now() + 10000;
    while (!output.includes("watermark_worker_started")) {
      if (
        failed ||
        child.exitCode !== null ||
        child.signalCode ||
        Date.now() > deadline
      )
        throw new Error("测试 Worker 未就绪，请先构建 Worker 并安装 Chromium");
      await new Promise((r) => setTimeout(r, 50));
    }
    return { cleanup, pid: child.pid, output: () => output };
  } catch (e) {
    await cleanup();
    throw e;
  }
}
