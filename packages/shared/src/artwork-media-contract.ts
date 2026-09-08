import { z } from "zod";

export const ARTWORK_MAX_BYTES = 20 * 1024 * 1024;
export const ARTWORK_MAX_PIXELS = 40_000_000;
export const ARTWORK_MAX_SIDE = 12_000;
export const ARTWORK_PREVIEW_SIDE = 640;
export const ArtworkUploadInput = z
  .object({
    requestId: z.string().uuid(),
    revision: z.number().int().min(0).max(2147483646),
  })
  .strict();
export type ArtworkUploadInput = z.infer<typeof ArtworkUploadInput>;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const ArtworkUploadMetadata = z.object({
  fileName: z.string().min(1).max(200),
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  bytes: z.number().int().positive().max(ARTWORK_MAX_BYTES),
  sha256: hash,
  width: z.number().int().positive().max(ARTWORK_MAX_SIDE),
  height: z.number().int().positive().max(ARTWORK_MAX_SIDE),
  previewSha256: hash,
  previewBytes: z
    .number()
    .int()
    .positive()
    .max(2 * 1024 * 1024),
  previewWidth: z.number().int().positive().max(ARTWORK_PREVIEW_SIDE),
  previewHeight: z.number().int().positive().max(ARTWORK_PREVIEW_SIDE),
});
export type ArtworkUploadMetadata = z.infer<typeof ArtworkUploadMetadata>;
export type ArtworkUploadStatus = "pending" | "ready" | "failed" | "discarded";
export type ArtworkUploadView = ArtworkUploadMetadata & {
  id: string;
  status: ArtworkUploadStatus;
  current: boolean;
  cleanupComplete: boolean;
  error: string | null;
  createdAt: string;
  previewUrl: string | null;
};
export type ArtworkMediaView = {
  productId: string;
  revision: number;
  canUpload: boolean;
  blockedReason: string | null;
  storageConfigured: boolean;
  current: ArtworkUploadView | null;
  uploads: ArtworkUploadView[];
};
