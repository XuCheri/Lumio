import type { AppleStore } from "./purchase-flow";

/** Android China and web do not use Apple's native billing bridge. */
export const appleStore: AppleStore | null = null;
