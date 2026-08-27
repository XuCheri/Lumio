import { createHash, createHmac } from "node:crypto";

export type PresignInput = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  storageKey: string;
  expiresSeconds: number;
  now?: Date;
};

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function hex(value: Buffer): string {
  return value.toString("hex");
}

function encodePath(storageKey: string): string {
  return storageKey
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");
}

function amzDate(now: Date): { date: string; stamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { date: iso.slice(0, 8), stamp: iso.slice(0, 15) + "Z" };
}

/** AWS SigV4 预签名 GET。MinIO / 阿里云 OSS(S3 兼容) 都可用。 */
export function presignGetObject(input: PresignInput): { url: string; expiresAt: Date } {
  const now = input.now ?? new Date();
  const { date, stamp } = amzDate(now);
  const endpoint = new URL(input.endpoint);
  const host = endpoint.host;
  const objectPath = encodePath(input.storageKey);
  const canonicalUri = `${endpoint.pathname.replace(/\/$/, "")}/${input.bucket}/${objectPath}`.replace(
    /\/{2,}/g,
    "/",
  );
  const credential = `${input.accessKey}/${date}/${input.region}/s3/aws4_request`;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": credential,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(input.expiresSeconds),
    "X-Amz-SignedHeaders": "host",
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key] ?? "")}`)
    .join("&");
  const canonicalRequest = [
    "GET",
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const hashed = createHash("sha256").update(canonicalRequest).digest("hex");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    stamp,
    `${date}/${input.region}/s3/aws4_request`,
    hashed,
  ].join("\n");
  const kDate = hmac(`AWS4${input.secretKey}`, date);
  const kRegion = hmac(kDate, input.region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = hex(hmac(kSigning, stringToSign));
  const origin = `${endpoint.protocol}//${host}${endpoint.pathname.replace(/\/$/, "")}`;
  const url = `${origin}/${input.bucket}/${objectPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  return {
    url,
    expiresAt: new Date(now.getTime() + input.expiresSeconds * 1000),
  };
}
