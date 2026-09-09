/** Keep API-relative preview references usable on native clients and separately hosted H5. */
export function normalizeApiMedia<T>(value: T, base: string): T {
  if (!/^https?:\/\//.test(base)) return value;
  function visit(input: unknown): unknown {
    if (Array.isArray(input)) return input.map(visit);
    if (input === null || typeof input !== "object") return input;
    return Object.fromEntries(
      Object.entries(input).map(([key, item]) => [
        key,
        (key === "coverUrl" || key === "thumbUrl") &&
        typeof item === "string" &&
        item.startsWith("/api/")
          ? new URL(item, base).toString()
          : visit(item),
      ]),
    );
  }
  return visit(value) as T;
}
