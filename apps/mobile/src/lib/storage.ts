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

export const appStorage: StateStorage =
  Platform.OS === "web"
    ? typeof localStorage !== "undefined"
      ? (localStorage as unknown as StateStorage)
      : memoryStorage
    : AsyncStorage;
