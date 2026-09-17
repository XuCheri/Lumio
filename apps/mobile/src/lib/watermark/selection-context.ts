import { fitImage, parseImageDataUrl, type PickedImage } from "./image-data";

export function readSelectionImage(value: unknown): PickedImage | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") throw new Error("Invalid saved image");
  const image = value as PickedImage;
  if (
    typeof image.uri !== "string" ||
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height)
  )
    throw new Error("Invalid saved image");
  fitImage(image.width, image.height, 4096);
  if (image.width > 4096 || image.height > 4096)
    throw new Error("Invalid saved image size");
  parseImageDataUrl(image.uri);
  return { uri: image.uri, width: image.width, height: image.height };
}

export function readSelectionValues(
  value: unknown,
  images = false,
): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid saved values");
  const entries = Object.entries(value);
  if (entries.length > 500) throw new Error("Too many saved values");
  for (const [key, text] of entries) {
    if (key.length > 200 || typeof text !== "string")
      throw new Error("Invalid saved value");
    if (images) parseImageDataUrl(text);
    else if (text.length > 100000) throw new Error("Invalid saved text");
  }
  return Object.fromEntries(entries);
}

export function selectionRoute(
  pathname: string,
  params: Record<string, unknown>,
) {
  if (pathname === "/profile/edit") return pathname;
  const keys =
    pathname === "/watermark/product-apply"
      ? ["productId", "versionId"]
      : pathname === "/watermark/apply"
        ? [typeof params.draftId === "string" ? "draftId" : "flowId"]
        : ["draftId", "fresh", "kind"];
  const query = keys
    .filter((key) => typeof params[key] === "string" && params[key])
    .map((key) => `${key}=${encodeURIComponent(params[key] as string)}`)
    .join("&");
  return `${pathname}${query ? `?${query}` : ""}`;
}
