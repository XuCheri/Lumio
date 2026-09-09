import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import sharp from "sharp";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { itemPublication, PoolPublication } from "./publication";

export async function watermarkCatalogPreview(input: Buffer) {
  const { data, info } = await sharp(input, {
    limitInputPixels: 4000000,
    failOn: "warning",
  })
    .resize({
      width: 640,
      height: 640,
      fit: "inside",
      withoutEnlargement: true,
    })
    .toBuffer({ resolveWithObject: true });
  const svg = Buffer.from(
    `<svg width="${info.width}" height="${info.height}" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="mark" width="180" height="100" patternUnits="userSpaceOnUse" patternTransform="rotate(-25)"><text x="4" y="50" font-family="sans-serif" font-size="17" font-weight="bold" fill="white" fill-opacity="0.65" stroke="#333" stroke-width="0.5">LUMIO · PREVIEW</text></pattern></defs><rect width="100%" height="100%" fill="url(#mark)"/></svg>`,
  );
  return sharp(data)
    .composite([{ input: svg }])
    .webp({ quality: 70 })
    .toBuffer();
}
@Injectable()
export class CatalogPreviewService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}
  async get(itemId: string) {
    const item = await this.prisma.poolItem.findUnique({
      where: { id: itemId },
      include: { version: { include: { pool: true } } },
    });
    const snapshot = item && itemPublication(item);
    if (
      !item ||
      !snapshot ||
      !item.version.pool.sourceDraftId ||
      !PoolPublication.safeParse(item.version.publication).success
    )
      throw new NotFoundException("预览不存在");
    const preview = await this.prisma.fileVariant.findFirst({
      where: {
        id: snapshot.previewVariantId,
        productId: snapshot.productId,
        artworkUploadId: snapshot.uploadId,
        kind: "preview",
        artworkUpload: { status: "ready" },
      },
    });
    if (!preview?.sha256) throw new NotFoundException("预览暂不可用");
    // Historical published thumbnails remain available for acquired assets; never return clean previews or masters.
    return watermarkCatalogPreview(
      await this.storage.readPreview(
        preview.storageKey,
        preview.bytes,
        preview.sha256,
      ),
    );
  }
}
