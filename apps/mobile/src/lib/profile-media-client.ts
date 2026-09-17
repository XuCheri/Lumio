import { ProfileAvatarView, PROFILE_AVATAR_MAX_BYTES } from "@lumio/shared";
import { SessionChangedError, type HttpOpts } from "./auth-client";
import {
  parseImageDataUrl,
  readBlobDataUrl,
  releaseBlob,
  type ImageUpload,
} from "./watermark/image-data";

/** Uploads remain private until PATCH /auth/me selects their id. */
export function createProfileMediaClient(options: {
  request<T>(path: string, options: HttpOpts): Promise<T>;
  createUpload(source: string): Promise<ImageUpload>;
  getEpoch(): number;
}) {
  return {
    async upload(source: string, requestId: string, signal?: AbortSignal) {
      const epoch = options.getEpoch();
      const assertCurrent = () => {
        if (options.getEpoch() !== epoch) throw new SessionChangedError();
        if (signal?.aborted) throw new Error("请求已取消");
      };
      parseImageDataUrl(source, PROFILE_AVATAR_MAX_BYTES);
      const upload = await options.createUpload(source);
      try {
        assertCurrent();
        upload.formData.append("requestId", requestId);
        const receipt = ProfileAvatarView.safeParse(
          await options.request<unknown>("/auth/me/avatars", {
            method: "POST",
            formData: upload.formData,
            auth: true,
            signal,
          }),
        );
        assertCurrent();
        if (!receipt.success || receipt.data.id !== requestId)
          throw new Error("头像上传结果无法确认，请重试");
        const view = receipt.data;
        const blob = await options.request<Blob>(
          `/auth/me/avatars/${view.id}`,
          {
            auth: true,
            responseType: "blob",
            signal,
          },
        );
        try {
          assertCurrent();
          const preview = await readBlobDataUrl(blob);
          assertCurrent();
          const image = parseImageDataUrl(preview, PROFILE_AVATAR_MAX_BYTES);
          if (image.mime !== view.mime || image.bytes !== view.bytes)
            throw new Error("头像预览无法确认，请重试");
          return { view, preview };
        } finally {
          releaseBlob(blob);
        }
      } finally {
        upload.dispose();
      }
    },
  };
}
