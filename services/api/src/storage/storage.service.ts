import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import {
  CREDENTIAL_GROUPS,
  credentialMessage,
  missingKeys,
} from "../config/credentials";
import { PrismaService } from "../prisma/prisma.service";
import { presignGetObject } from "./s3-presign";

const PREFERRED_VARIANTS = ["traced_original", "original_master", "psd_package", "live2d_package"] as const;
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
    const missing = this.missingStorageKeys();
    if (missing.length > 0) {
      throw new ServiceUnavailableException(
        credentialMessage(CREDENTIAL_GROUPS.storage.label, missing),
      );
    }

    const entitlement = await this.prisma.entitlement.findFirst({
      where: { id: entitlementId, userId },
    });
    if (!entitlement) {
      throw new NotFoundException("授权不存在");
    }

    const variants = await this.prisma.fileVariant.findMany({
      where: { productId: entitlement.productId },
    });
    const variant =
      PREFERRED_VARIANTS.map((kind) =>
        variants.find((row) => row.kind === kind),
      ).find(Boolean) ?? variants[0];
    if (!variant) {
      throw new NotFoundException("交付文件尚未入库，请运营上传后再下载");
    }

    const signed = presignGetObject({
      endpoint: this.require("S3_ENDPOINT"),
      region: this.config.get<string>("S3_REGION")?.trim() || "us-east-1",
      bucket: this.require("S3_BUCKET"),
      accessKey: this.require("S3_ACCESS_KEY"),
      secretKey: this.require("S3_SECRET_KEY"),
      storageKey: variant.storageKey,
      expiresSeconds: DOWNLOAD_TTL_SECONDS,
    });

    if (entitlement.status === "verified") {
      await this.prisma.entitlement.update({
        where: { id: entitlement.id },
        data: { status: "downloadable" },
      });
    }

    return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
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
