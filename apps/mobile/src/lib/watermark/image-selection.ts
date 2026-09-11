import type { createSelectionManager } from "./selection-manager";

// Web uses the normal input callback. The native module enables Android recovery.
export const imageSelection: ReturnType<typeof createSelectionManager> | null =
  null;
