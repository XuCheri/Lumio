import {
  NICKNAME_MAX_LENGTH,
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_AVATAR_MAX_BYTES,
  ProfileAvatarId,
} from "@lumio/shared";
import { parseImageDataUrl } from "./watermark/image-data";

export type ProfileAvatarDraft = { id?: string | null; preview?: string };
export type ProfileSelectionContext = {
  version: 1;
  token: string;
  name: string;
  bio: string;
  avatar: ProfileAvatarDraft;
};

/** Restored picker data is a local draft; it never publishes account changes. */
export function readProfileSelection(value: unknown): ProfileSelectionContext {
  if (!value || typeof value !== "object")
    throw new Error("资料草稿已失效，请重新选择头像");
  const data = value as ProfileSelectionContext;
  if (
    data.version !== 1 ||
    !ProfileAvatarId.safeParse(data.token).success ||
    typeof data.name !== "string" ||
    data.name.length > NICKNAME_MAX_LENGTH ||
    typeof data.bio !== "string" ||
    data.bio.length > PROFILE_BIO_MAX_LENGTH ||
    !data.avatar ||
    typeof data.avatar !== "object"
  )
    throw new Error("资料草稿已失效，请重新选择头像");
  const { id, preview } = data.avatar;
  if (id !== undefined && id !== null && !ProfileAvatarId.safeParse(id).success)
    throw new Error("头像草稿已失效，请重新选择");
  if (typeof id === "string") {
    if (typeof preview !== "string")
      throw new Error("头像草稿已失效，请重新选择");
    parseImageDataUrl(preview, PROFILE_AVATAR_MAX_BYTES);
  } else if (preview !== undefined)
    throw new Error("头像草稿已失效，请重新选择");
  return {
    version: 1,
    token: data.token,
    name: data.name,
    bio: data.bio,
    avatar: { id, preview },
  };
}
