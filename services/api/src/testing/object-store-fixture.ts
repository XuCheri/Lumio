import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { CreateBucketCommand } from "@aws-sdk/client-s3";
import { objectClient, type ObjectConfig } from "../storage/object-storage";
import { postgresIntegrationEnabled } from "./postgres";
import { startLocalObjectStore } from "./local-object-store";

// Fixed official multi-architecture image, used only for disposable synthetic-data tests.
export const TEST_OBJECT_STORE_IMAGE =
  "minio/minio@sha256:14cea493d9a34af32f524e538b8346cf79f3321eff8e708c1e2960462bd8936e";
export async function initializeTestBucket(
  create: () => Promise<unknown>,
  timeoutMs = 20_000,
) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      await create();
      return;
    } catch (error) {
      // MinIO can report healthy before its S3 subsystem accepts bucket operations.
      if (
        !(error instanceof Error) ||
        error.name !== "XMinioServerNotInitialized" ||
        Date.now() >= deadline
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}
export async function createObjectStoreFixture() {
  if (!postgresIntegrationEnabled())
    throw new Error("对象存储夹具只允许在专用测试环境运行");
  const name = `lumio-object-test-${randomUUID().slice(0, 8)}`;
  const run = (args: string[]) => {
    const result = spawnSync("docker", args, {
      encoding: "utf8",
      timeout: 180_000,
    });
    if (result.error || result.status !== 0)
      throw new Error(`测试对象存储 Docker 操作失败：${args[0]}`);
    return result.stdout.trim();
  };
  let started = false;
  let local: Awaited<ReturnType<typeof startLocalObjectStore>> | undefined;
  const cleanup = async () => {
    await local?.cleanup();
    if (started) {
      run(["rm", "-fv", name]);
      started = false;
    }
  };
  try {
    const binary = process.env.LUMIO_TEST_MINIO_BIN;
    const accessKey = "lumio-test";
    // Unique credentials also prevent accidentally using another service in a port race.
    const secretKey = `lumio-test-${randomUUID()}`;
    let address: string;
    if (binary) {
      local = await startLocalObjectStore(binary, accessKey, secretKey);
      address = local.address;
    } else {
      run([
        "run",
        "-d",
        "--name",
        name,
        "--memory=512m",
        "--cpus=1",
        "-p",
        "127.0.0.1::9000",
        "-e",
        "MINIO_ROOT_USER=lumio-test",
        "-e",
        `MINIO_ROOT_PASSWORD=${secretKey}`,
        TEST_OBJECT_STORE_IMAGE,
        "server",
        "/data",
      ]);
      started = true;
      address = run(["port", name, "9000/tcp"]);
    }
    if (!/^127\.0\.0\.1:\d+$/.test(address))
      throw new Error("测试存储必须只监听本机回环地址");
    const config: ObjectConfig = {
      endpoint: `http://${address}`,
      region: "us-east-1",
      bucket: "lumio-test-artworks",
      accessKey,
      secretKey,
      style: "path",
    };
    const deadline = Date.now() + 20_000;
    while (true) {
      local?.assertRunning();
      try {
        const response = await fetch(`${config.endpoint}/minio/health/ready`, {
          signal: AbortSignal.timeout(1000),
        });
        if (response.ok) break;
      } catch {}
      if (Date.now() >= deadline) throw new Error("测试对象存储未就绪");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const client = objectClient(config);
    try {
      await initializeTestBucket(() =>
        client.send(new CreateBucketCommand({ Bucket: config.bucket })),
      );
    } finally {
      client.destroy();
    }
    return {
      name,
      config,
      cleanup,
      env: {
        S3_ENDPOINT: config.endpoint,
        S3_REGION: config.region,
        S3_BUCKET: config.bucket,
        S3_ACCESS_KEY: config.accessKey,
        S3_SECRET_KEY: config.secretKey,
        S3_ADDRESSING_STYLE: config.style,
        S3_PUBLIC_ENDPOINT: "",
        S3_PUBLIC_ADDRESSING_STYLE: "",
      },
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
