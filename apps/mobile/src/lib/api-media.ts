import { parseHomeAdImageUrl, parseProfileAvatarUrl } from "@lumio/shared";

export function resolveProfileAvatarUrl(
  imageUrl: string,
  apiBase: string,
): string {
  if (!parseProfileAvatarUrl(imageUrl) || !/^https?:\/\//.test(apiBase))
    return imageUrl;
  return new URL(imageUrl, apiBase).toString();
}

/** Resolve after feed validation, keeping the write contract independent of a device's API origin. */
export function resolveHomeAdImageUrl(imageUrl: string, apiBase: string) {
  if (!parseHomeAdImageUrl(imageUrl) || !/^https?:\/\//.test(apiBase))
    return imageUrl;
  return new URL(imageUrl, apiBase).toString();
}

/** Keep API-relative preview references usable on native clients and separately hosted H5. */
export function normalizeApiMedia<T>(value: T, base: string): T {
  if (!/^https?:\/\//.test(base)) return value;
  function visit(input: unknown): unknown {
    if (Array.isArray(input)) return input.map(visit);
    if (input === null || typeof input !== "object") return input;
    return Object.fromEntries(
      Object.entries(input).map(([key, item]) => [
        key,
        typeof item === "string" &&
        (((key === "coverUrl" || key === "thumbUrl") &&
          item.startsWith("/api/")) ||
          (key === "avatarUrl" && parseProfileAvatarUrl(item)))
          ? new URL(item, base).toString()
          : visit(item),
      ]),
    );
  }
  return visit(value) as T;
}
