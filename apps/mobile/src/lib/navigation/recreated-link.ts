/** Convert an Android launch URL to a local Router path, preserving encoded params. */
export function recreatedLinkPath(value: string): string | null {
  if (value.length > 8192 || /[\\\s\u0000-\u001f\u007f]/.test(value))
    return null;
  if (!/^lumio:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port) return null;
    const path = `/${url.hostname}${url.pathname}`;
    // Triple slash URLs have no host; do not turn their path into two slashes.
    const local = url.hostname ? path : url.pathname || "/";
    const decoded = decodeURIComponent(local);
    if (
      !decoded.startsWith("/") ||
      decoded.startsWith("//") ||
      /[\\\u0000-\u001f\u007f]/.test(decoded)
    )
      return null;
    return `${local}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export interface RecreatedLinkStore {
  takeRecreatedLink(): { id: string; url: string } | null;
}

export interface ActivityLinkStore extends RecreatedLinkStore {
  rememberPath(path: string): void;
}

/** Native consumption is atomic, so repeated resume/mount effects cannot replay it. */
export function recoverActivityLink(
  store: RecreatedLinkStore | null,
  ready: boolean,
  navigate: (path: string) => void,
) {
  if (!ready || !store) return;
  const link = store.takeRecreatedLink();
  if (!link) return;
  const path = recreatedLinkPath(link.url);
  if (path) navigate(path);
}
