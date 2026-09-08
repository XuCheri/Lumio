import {
  Inject,
  Injectable,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Entitlement, FileVariant, FileVariantKind } from "@prisma/client";

import {
  CREDENTIAL_GROUPS,
  credentialMessage,
  missingKeys,
} from "../config/credentials";
import { PrismaService } from "../prisma/prisma.service";
import { presignGetObject } from "./s3-presign";

// A flow grants application rights, not a downloadable source file or package.
const DELIVERY_VARIANTS: Readonly<Record<string, FileVariantKind | undefined>> =
  {
    image: "traced_original",
    psd_package: "psd_package",
    live2d_package: "live2d_package",
  };
const DOWNLOAD_TTL_SECONDS = 15 * 60;

@Injectable()
export class StorageService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  missingStorageKeys(): string[] {
    return missingKeys(this.env(), CREDENTIAL_GROUPS.storage);
  }

  async signEntitlementDownload(
    userId: string,
    entitlementId: string,
  ): Promise<{ url: string; expiresAt: string }> {
    return this.prisma.$transaction(async (tx) => {
      // Re-read under the lock so a queued download observes committed expiry/revocation.
      const [entitlement] = await tx.$queryRaw<Entitlement[]>`
      SELECT * FROM "Entitlement" WHERE id = ${entitlementId} AND "userId" = ${userId} FOR UPDATE
    `;
      if (!entitlement) {
        throw new NotFoundException("授权不存在");
      }
      this.assertUsable(entitlement);
      const kind = Object.hasOwn(DELIVERY_VARIANTS, entitlement.deliveryType)
        ? DELIVERY_VARIANTS[entitlement.deliveryType]
        : undefined;
      if (!kind)
        throw new UnprocessableEntityException("该权益不支持直接下载文件");

      // The composite FK enforces product consistency; never use product-wide legacy files.
      const [variant] = await tx.$queryRaw<FileVariant[]>`
        SELECT * FROM "FileVariant" WHERE "productId" = ${entitlement.productId}
        AND "entitlementId" = ${entitlementId} AND kind = ${kind}::"FileVariantKind"
        ORDER BY "createdAt" DESC, id DESC LIMIT 1 FOR SHARE
      `;
      if (!variant) {
        throw new NotFoundException(
          "该权益的交付成品尚未就绪，请完成打码后再下载",
        );
      }
      if (!variant.storageKey.trim() || variant.bytes <= 0)
        throw new NotFoundException("交付成品不可用，请稍后重试");

      const missing = this.missingStorageKeys();
      if (missing.length > 0)
        throw new ServiceUnavailableException(
          credentialMessage(CREDENTIAL_GROUPS.storage.label, missing),
        );
      if (entitlement.status === "verified") {
        await tx.entitlement.update({
          where: { id: entitlement.id },
          data: { status: "downloadable" },
        });
      }
      // Signing neither confirms a download nor consumes an application/rendering credit.
      // Calculate after lock waits; the URL must not outlive the entitlement.
      const now = new Date();
      const expiresSeconds = this.assertUsable(entitlement, now);
      const signed = presignGetObject({
        endpoint: this.require("S3_ENDPOINT"),
        region: this.config.get<string>("S3_REGION")?.trim() || "us-east-1",
        bucket: this.require("S3_BUCKET"),
        accessKey: this.require("S3_ACCESS_KEY"),
        secretKey: this.require("S3_SECRET_KEY"),
        storageKey: variant.storageKey,
        expiresSeconds,
        now,
      });
      return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
    });
  }

  private assertUsable(entitlement: Entitlement, now = new Date()): number {
    if (
      !["verified", "downloadable", "downloaded"].includes(entitlement.status)
    )
      throw new ForbiddenException("授权已失效");
    if (
      (entitlement.remainingUses !== null && entitlement.remainingUses <= 0) ||
      (entitlement.kind === "credit_pack" && entitlement.remainingUses === null)
    )
      throw new ForbiddenException("授权可用次数不足");
    if (entitlement.kind === "membership_included" && !entitlement.expiresAt)
      throw new ForbiddenException("会员权益有效期尚未确认");
    const ttl = entitlement.expiresAt
      ? Math.min(
          DOWNLOAD_TTL_SECONDS,
          Math.floor((entitlement.expiresAt.getTime() - now.getTime()) / 1000),
        )
      : DOWNLOAD_TTL_SECONDS;
    if (ttl < 1) throw new ForbiddenException("授权已到期或即将到期");
    return ttl;
  }

  private env(): Record<string, unknown> {
    return {
      S3_ENDPOINT: this.config.get<string>("S3_ENDPOINT"),
      S3_BUCKET: this.config.get<string>("S3_BUCKET"),
      S3_ACCESS_KEY: this.config.get<string>("S3_ACCESS_KEY"),
      S3_SECRET_KEY: this.config.get<string>("S3_SECRET_KEY"),
    };
  }

  private require(key: string): string {
    const value = this.config.get<string>(key)?.trim();
    if (!value) {
      throw new ServiceUnavailableException(
        credentialMessage(CREDENTIAL_GROUPS.storage.label, [key]),
      );
    }
    return value;
  }
}
