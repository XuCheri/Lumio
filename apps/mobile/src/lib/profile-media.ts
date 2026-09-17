import { authClient } from "./http";
import { createProfileMediaClient } from "./profile-media-client";
import { createImageUpload } from "./watermark/image-file";

export const profileMedia = createProfileMediaClient({
  request: authClient.request,
  getEpoch: authClient.getEpoch,
  createUpload: createImageUpload,
});
