import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { appStorage } from "@/lib/storage";

/** 收藏 + 浏览记录（mock，本地持久化，存奖池 id；接后端时改为服务端同步）。 */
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
        set((s) => ({
          favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [id, ...s.favorites],
        })),
      recordView: (id) =>
        set((s) => ({ browsed: [id, ...s.browsed.filter((x) => x !== id)].slice(0, 50) })),
    }),
    { name: "lumio-collections", version: 1, storage: createJSONStorage(() => appStorage) },
  ),
);
