import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { StateStorage } from "zustand/middleware";

/** zustand persist 通用存储：Web 走 localStorage（H5 刷新保留），原生走 AsyncStorage。 */

const memoryStore: Record<string, string> = {};
const memoryStorage: StateStorage = {
  getItem: (k) => (k in memoryStore ? memoryStore[k] : null),
  setItem: (k, v) => {
    memoryStore[k] = v;
  },
  removeItem: (k) => {
    delete memoryStore[k];
  },
};

// localStorage 是 accessor：隐私模式/禁 Cookie/受限 iframe 下访问会直接抛 SecurityError，
// 必须 try/catch 实探，typeof 检查防不住。
function detectWebStorage(): StateStorage {
  try {
    const k = "__lumio_probe__";
    localStorage.setItem(k, "1");
    localStorage.removeItem(k);
    return localStorage as unknown as StateStorage;
  } catch {
    return memoryStorage;
  }
}

export const appStorage: StateStorage = Platform.OS === "web" ? detectWebStorage() : AsyncStorage;

// Authentication must report storage failures instead of silently claiming persistence.
export const authStorage: StateStorage = Platform.OS === "web" ? {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
} : AsyncStorage;
