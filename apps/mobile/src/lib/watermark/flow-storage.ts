import { Alert, Platform } from "react-native";
import type { StateStorage } from "zustand/middleware";

import { appStorage } from "@/lib/storage";

/**
 * 水印编辑器/流程专用持久化存储：
 * - 防抖 400ms：doc 含 dataURL 时每次 commit 同步 JSON.stringify+写 localStorage 会阻塞主线程（审查 perf high）
 * - 超配额提示：localStorage ~5MB，手机照片 dataURL 很容易超；之前静默失败用户毫无感知，刷新丢工作（审查 high）
 */

let lastWarnAt = 0;
function notifyQuota(): void {
  const now = Date.now();
  if (now - lastWarnAt < 30_000) return; // 节流：30s 最多提示一次
  lastWarnAt = now;
  const msg =
    "本地存储空间不足，最新改动可能不会在刷新后保留。建议尽快导出成品或保存流程。";
  if (Platform.OS === "web" && typeof window !== "undefined") window.alert(msg);
  else Alert.alert("存储空间不足", msg);
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const debouncedSafeStorage: StateStorage = {
  getItem: (k) => appStorage.getItem(k),
  removeItem: (k) => {
    const timer = timers.get(k);
    if (timer) clearTimeout(timer);
    timers.delete(k);
    return appStorage.removeItem(k);
  },
  setItem: (k, v) => {
    const t = timers.get(k);
    if (t) clearTimeout(t);
    timers.set(
      k,
      setTimeout(() => {
        timers.delete(k);
        try {
          const r = appStorage.setItem(k, v);
          if (r instanceof Promise) r.catch(notifyQuota);
        } catch {
          notifyQuota();
        }
      }, 400),
    );
  },
};
