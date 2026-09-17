import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { USE_REAL_API } from "@/lib/http";
import { appStorage } from "@/lib/storage";

/** 仅演示模式的设备收藏。旧数据无账号归属，真实模式不得读取或导入。 */
type CollectionsState = {
  favorites: string[]; // 收藏的奖池 id
  browsed: string[]; // 浏览记录（最近在前）
  isFavorite: (id: string) => boolean;
  toggleFavorite: (id: string) => void;
  recordView: (id: string) => void;
};

export const useCollections = create<CollectionsState>()(
  persist(
    (set, get) => ({
      favorites: [],
      browsed: [],
      isFavorite: (id) => get().favorites.includes(id),
      toggleFavorite: (id) =>
        !USE_REAL_API &&
        set((s) => ({
          favorites: s.favorites.includes(id)
            ? s.favorites.filter((x) => x !== id)
            : [id, ...s.favorites],
        })),
      recordView: (id) =>
        !USE_REAL_API &&
        set((s) => ({
          browsed: [id, ...s.browsed.filter((x) => x !== id)].slice(0, 50),
        })),
    }),
    {
      name: "lumio-collections",
      version: 1,
      skipHydration: USE_REAL_API,
      storage: createJSONStorage(() =>
        USE_REAL_API
          ? { getItem: () => null, setItem: () => {}, removeItem: () => {} }
          : appStorage,
      ),
    },
  ),
);
