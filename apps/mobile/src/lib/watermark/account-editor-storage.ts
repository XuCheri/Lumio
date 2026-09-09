import type { StateStorage } from "zustand/middleware";
import { appStorage } from "../storage";
import { debouncedSafeStorage } from "./flow-storage";

let generation = 0;
let activeKey: string | null = null;
let writable = false;

export const accountEditorStorage: StateStorage = {
  getItem: () => null, // Hydration waits until the server has confirmed the account.
  removeItem: () => undefined,
  setItem: (_key, value) => {
    if (activeKey && writable)
      return debouncedSafeStorage.setItem(activeKey, value);
  },
};
export async function restoreAccountEditor(
  userId: string | null,
  reset: () => void,
  restore: (state: unknown) => void,
  ready: () => void,
) {
  const ticket = ++generation;
  activeKey = userId ? `lumio-wm-editor-account-${userId}` : null;
  writable = false;
  reset();
  try {
    const raw = activeKey ? await appStorage.getItem(activeKey) : null;
    if (ticket !== generation) return;
    if (raw && raw.length < 12 * 1024 * 1024) restore(JSON.parse(raw).state);
  } catch {
    // A corrupt/unavailable local backup never substitutes another account's document.
  } finally {
    if (ticket === generation) {
      ready();
      writable = true;
    }
  }
}
