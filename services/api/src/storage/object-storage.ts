import { createHash } from "node:crypto";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  GetBucketAclCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  CREDENTIAL_GROUPS,
  credentialMessage,
  missingKeys,
} from "../config/credentials";

export type AddressingStyle = "path" | "virtual" | "cname";
export type ObjectConfig = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKey: string;
  secretKey: string;
  style: AddressingStyle;
};
export function objectClient(config: ObjectConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: {
      accessKeyId: config.accessKey,
      secretAccessKey: config.secretKey,
    },
    forcePathStyle: config.style === "path",
    bucketEndpoint: config.style === "cname",
    maxAttempts: 1,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    requestHandler: { connectionTimeout: 3000, requestTimeout: 25000 },
  });
}
export function objectBucket(config: ObjectConfig): string {
  // SDK v3 takes a bucket endpoint URL in Bucket when bucketEndpoint is enabled.
  return config.style === "cname" ? config.endpoint : config.bucket;
}
export function unsignedObjectUrl(config: ObjectConfig, key: string): string {
  const url = new URL(config.endpoint);
  if (config.style === "virtual")
    url.hostname = `${config.bucket}.${url.hostname}`;
  url.pathname = `${url.pathname.replace(/\/$/, "")}/${config.style === "path" ? config.bucket + "/" : ""}${key.split("/").map(encodeURIComponent).join("/")}`;
  return url.toString();
}
export async function signObject(
  config: ObjectConfig,
  key: string,
  expiresIn: number,
  now = new Date(),
) {
  const client = objectClient(config);
  try {
    const url = await getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: objectBucket(config), Key: key }),
      { expiresIn, signingDate: now },
    );
    return { url, expiresAt: new Date(now.getTime() + expiresIn * 1000) };
  } finally {
    client.destroy();
  }
}

@Injectable()
export class ObjectStorage {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}
  missingKeys() {
    return missingKeys(
      Object.fromEntries(
        CREDENTIAL_GROUPS.storage.keys.map((key) => [
          key,
          this.config.get(key),
        ]),
      ),
      CREDENTIAL_GROUPS.storage,
    );
  }
  settings(publicAccess = false): ObjectConfig {
    const missing = this.missingKeys();
    if (missing.length)
      throw new ServiceUnavailableException(
        credentialMessage(CREDENTIAL_GROUPS.storage.label, missing),
      );
    const endpoint =
      (publicAccess && this.config.get<string>("S3_PUBLIC_ENDPOINT")?.trim()) ||
      this.config.get<string>("S3_ENDPOINT")!.trim();
    const style =
      (publicAccess &&
        this.config.get<string>("S3_PUBLIC_ADDRESSING_STYLE")?.trim()) ||
      this.config.get<string>("S3_ADDRESSING_STYLE")?.trim() ||
      "virtual";
    try {
      const url = new URL(endpoint);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !["path", "virtual", "cname"].includes(style)
      )
        throw new Error();
    } catch {
      throw new ServiceUnavailableException("对象存储地址配置无效");
    }
    return {
      endpoint,
      style: style as AddressingStyle,
      bucket: this.config.get<string>("S3_BUCKET")!.trim(),
      region: this.config.get<string>("S3_REGION")?.trim() || "us-east-1",
      accessKey: this.config.get<string>("S3_ACCESS_KEY")!.trim(),
      secretKey: this.config.get<string>("S3_SECRET_KEY")!.trim(),
    };
  }
  private async withClient<T>(
    run: (client: S3Client, bucket: string, config: ObjectConfig) => Promise<T>,
  ): Promise<T> {
    const config = this.settings();
    const client = objectClient(config);
    try {
      return await run(client, objectBucket(config), config);
    } catch {
      throw new ServiceUnavailableException("私有素材存储暂不可用，请稍后重试");
    } finally {
      client.destroy();
    }
  }
  async assertPrivateBucket(): Promise<void> {
    await this.withClient(async (client, Bucket) => {
      const acl = await client.send(new GetBucketAclCommand({ Bucket }));
      if (
        // MinIO returns an empty owner ID and omits the matching grantee ID.
        typeof acl.Owner?.ID !== "string" ||
        !acl.Grants?.length ||
        acl.Grants.some(
          (grant) =>
            grant.Grantee?.Type !== "CanonicalUser" ||
            (grant.Grantee.ID ?? "") !== acl.Owner!.ID ||
            grant.Permission !== "FULL_CONTROL",
        )
      )
        throw new Error("private bucket required");
    });
  }
  async putPrivate(key: string, data: Buffer, mime: string): Promise<void> {
    await this.withClient(async (client, Bucket) => {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: data,
          ContentType: mime,
          ContentLength: data.length,
          ContentMD5: createHash("md5").update(data).digest("base64"),
          Metadata: { sha256: createHash("sha256").update(data).digest("hex") },
          ACL: "private",
          CacheControl: "no-store",
          ContentDisposition: "attachment",
        }),
      );
    });
  }
  async assertAnonymousDenied(key: string): Promise<void> {
    const configs = [this.settings(), this.settings(true)];
    for (const url of new Set(
      configs.map((config) => unsignedObjectUrl(config, key)),
    )) {
      try {
        const response = await fetch(url, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(5000),
          headers: { Range: "bytes=0-0" },
        });
        await response.body?.cancel();
        if (response.status !== 403)
          throw new Error("anonymous object access is not denied");
      } catch {
        throw new ServiceUnavailableException(
          "素材私有访问校验失败，请检查存储权限",
        );
      }
    }
  }
  async readPreview(
    key: string,
    bytes: number,
    sha256: string,
  ): Promise<Buffer> {
    return this.readPrivate(key, bytes, sha256, 2 * 1024 * 1024);
  }
  /** Bounded, integrity-checked private reads; callers must check ownership first. */
  async readPrivate(
    key: string,
    bytes: number,
    sha256: string,
    maxBytes: number,
  ): Promise<Buffer> {
    if (
      !Number.isInteger(bytes) ||
      bytes < 1 ||
      bytes > maxBytes ||
      maxBytes > 20 * 1024 * 1024
    )
      throw new ServiceUnavailableException("素材大小校验失败");
    return this.withClient(async (client, Bucket) => {
      const object = await client.send(
        new GetObjectCommand({
          Bucket,
          Key: key,
          Range: `bytes=0-${maxBytes - 1}`,
        }),
      );
      const chunks: Buffer[] = [];
      let received = 0;
      for await (const chunk of object.Body as AsyncIterable<Uint8Array>) {
        received += chunk.length;
        if (
          received > bytes ||
          received > maxBytes ||
          (object.ContentRange && !object.ContentRange.endsWith(`/${bytes}`))
        )
          throw new Error("oversized private object");
        chunks.push(Buffer.from(chunk));
      }
      const buffer = Buffer.concat(chunks);
      if (
        buffer.length !== bytes ||
        createHash("sha256").update(buffer).digest("hex") !== sha256
      )
        throw new Error("preview mismatch");
      return buffer;
    });
  }
  async assertObject(
    key: string,
    bytes: number,
    sha256: string,
  ): Promise<void> {
    await this.withClient(async (client, Bucket) => {
      const object = await client.send(
        new HeadObjectCommand({ Bucket, Key: key }),
      );
      if (object.ContentLength !== bytes || object.Metadata?.sha256 !== sha256)
        throw new Error("object metadata mismatch");
    });
  }
  async remove(key: string): Promise<void> {
    await this.withClient(async (client, Bucket) => {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    });
  }
}
