import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { postgresIntegrationEnabled } from "./postgres";

async function unusedPort() {
  const server = createServer();
  return new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("无法分配测试存储端口"));
        return;
      }
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

/** Explicit opt-in for a local MinIO executable; CI still uses the pinned Docker image. */
export async function startLocalObjectStore(
  binary: string,
  accessKey: string,
  secretKey: string,
) {
  if (!postgresIntegrationEnabled() || !isAbsolute(binary))
    throw new Error("本地 MinIO 仅接受专用测试环境和绝对可执行文件路径");
  await access(binary, constants.X_OK);
  const directory = await mkdtemp(join(tmpdir(), "lumio-minio-test-"));
  try {
    const port = await unusedPort();
    const child = spawn(
      binary,
      [
        "server",
        join(directory, "data"),
        "--address",
        `127.0.0.1:${port}`,
        "--console-address",
        "127.0.0.1:0",
        "--certs-dir",
        join(directory, "certs"),
        "--quiet",
      ],
      {
        cwd: directory,
        // Do not inherit a developer's MinIO configuration or credentials.
        env: {
          PATH: process.env.PATH,
          TMPDIR: directory,
          MINIO_ROOT_USER: accessKey,
          MINIO_ROOT_PASSWORD: secretKey,
          MINIO_BROWSER: "off",
          MINIO_UPDATE: "off",
          GOMAXPROCS: "2",
          GOMEMLIMIT: "512MiB",
        },
        stdio: "ignore",
      },
    );
    let stopped = false;
    const finished = new Promise<void>((resolve) => {
      child.once("error", () => {
        stopped = true;
      });
      child.once("close", () => {
        stopped = true;
        resolve();
      });
    });
    let closing: Promise<void> | undefined;
    return {
      address: `127.0.0.1:${port}`,
      assertRunning() {
        if (stopped || child.exitCode !== null || child.signalCode !== null)
          throw new Error("本地测试 MinIO 已退出，请核对可执行文件和端口");
      },
      cleanup() {
        return (closing ??= (async () => {
          if (!stopped) child.kill("SIGTERM");
          const timer = setTimeout(() => {
            if (!stopped) child.kill("SIGKILL");
          }, 5_000);
          try {
            await finished;
          } finally {
            clearTimeout(timer);
          }
          await rm(directory, { recursive: true, force: true });
        })());
      },
    };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
