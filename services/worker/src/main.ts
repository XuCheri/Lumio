import { setTimeout as delay } from "node:timers/promises";
import { WorkerClient } from "./client";

async function main() {
  const client = new WorkerClient(
    process.env.WATERMARK_API_ORIGIN ?? "",
    process.env.WATERMARK_WORKER_TOKEN?.trim() ?? "",
  );
  const controller = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => controller.abort());
  console.log(
    JSON.stringify({
      event: "watermark_worker_started",
      workerId: client.workerId,
    }),
  );
  while (!controller.signal.aborted) {
    try {
      if (await client.once(controller.signal)) continue;
    } catch {
      if (!controller.signal.aborted)
        console.error(
          JSON.stringify({ event: "watermark_worker_unavailable" }),
        );
    }
    await delay(2000, undefined, { signal: controller.signal }).catch(
      () => undefined,
    );
  }
}
void main().catch(() => {
  console.error("执行服务配置或启动失败");
  process.exitCode = 1;
});
