import assert from "node:assert/strict";
import test from "node:test";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { objectClient } from "../storage/object-storage";
import { createObjectStoreFixture } from "./object-store-fixture";
import { postgresIntegrationEnabled } from "./postgres";

test(
  "真实 MinIO 夹具隔离文件与凭证，重复清理不会停止其他实例",
  { skip: !postgresIntegrationEnabled(), timeout: 180_000 },
  async (t) => {
    const first = await createObjectStoreFixture();
    t.after(() => first.cleanup());
    const second = await createObjectStoreFixture();
    t.after(() => second.cleanup());
    const client = objectClient(first.config);
    const other = objectClient(second.config);
    const wrongCredentials = objectClient({
      ...second.config,
      secretKey: first.config.secretKey,
    });
    t.after(() => {
      client.destroy();
      other.destroy();
      wrongCredentials.destroy();
    });
    const Key = "fixture-isolation.txt";
    const Body = Buffer.from("Lumio disposable object store");
    await client.send(
      new PutObjectCommand({ Bucket: first.config.bucket, Key, Body }),
    );
    const saved = await client.send(
      new GetObjectCommand({ Bucket: first.config.bucket, Key }),
    );
    assert.deepEqual(
      Buffer.from(await saved.Body!.transformToByteArray()),
      Body,
    );
    await assert.rejects(
      other.send(new GetObjectCommand({ Bucket: second.config.bucket, Key })),
      { name: "NoSuchKey" },
    );
    await assert.rejects(
      wrongCredentials.send(
        new GetObjectCommand({ Bucket: second.config.bucket, Key }),
      ),
      { name: "SignatureDoesNotMatch" },
    );
    await first.cleanup();
    await first.cleanup();
    await assert.rejects(
      fetch(`${first.config.endpoint}/minio/health/ready`, {
        signal: AbortSignal.timeout(1000),
      }),
    );
    // Exercise the surviving instance through S3, not just a health response.
    await other.send(
      new PutObjectCommand({ Bucket: second.config.bucket, Key, Body }),
    );
    const surviving = await other.send(
      new GetObjectCommand({ Bucket: second.config.bucket, Key }),
    );
    assert.deepEqual(
      Buffer.from(await surviving.Body!.transformToByteArray()),
      Body,
    );
    await second.cleanup();
    await assert.rejects(
      fetch(`${second.config.endpoint}/minio/health/ready`, {
        signal: AbortSignal.timeout(1000),
      }),
    );
  },
);
