import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

// No host credentials, mounts or production services are used by this check.
const image =
  process.env.LUMIO_WORKER_TEST_IMAGE || "lumio-watermark-worker:test";
const result = spawnSync(
  "docker",
  [
    "run",
    "--rm",
    "--init",
    "--read-only",
    "--network=none",
    "--tmpfs",
    "/tmp:size=536870912,mode=1777",
    "--shm-size=512m",
    "--memory=1536m",
    "--cpus=1",
    "--pids-limit=512",
    "--cap-drop=ALL",
    "--security-opt",
    "no-new-privileges:true",
    "--security-opt",
    `seccomp=${resolve("infra/docker/worker/seccomp.json")}`,
    image,
    "node",
    "--test",
    "dist/render.test.js",
  ],
  { stdio: "inherit", timeout: 120000 },
);
if (result.error)
  console.error("Worker 容器验证未完成：", result.error.message);
process.exitCode = result.status ?? 1;
