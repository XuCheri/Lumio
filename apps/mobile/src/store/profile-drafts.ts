import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { appStorage } from "@/lib/storage";

/** 签名尚未接入账号 API，按账号保存到当前设备，避免刷新丢失或串号。 */
export const useProfileDrafts = create<{
  bios: Record<string, string>;
  setBio: (userId: string, bio: string) => void;
}>()(
  persist(
    (set) => ({
      bios: {},
      setBio: (userId, bio) =>
        set((s) => ({ bios: { ...s.bios, [userId]: bio } })),
    }),
    {
      name: "lumio-profile-drafts",
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ bios: s.bios }),
    },
  ),
);
