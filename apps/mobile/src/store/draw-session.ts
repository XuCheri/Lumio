import { create } from "zustand";

import type { GachaDrawResultItem } from "@lumio/shared";

import type { DrawKind } from "./gacha";

/**
 * 一次抽卡的临时会话（内存态，故意不持久化）。
 * 抽卡在导航到 /draw/[id] 之前执行并写入这里，draw 页只负责播动画和展示结果——
 * 因此 H5 刷新/前进/深链 /draw/[id] 不会重复扣费，只会回到奖池页。
 */

export type DrawSession = {
  poolId: string;
  kind: DrawKind;
  results: GachaDrawResultItem[];
  seq: number; // 每次抽卡递增，驱动 draw 页重放动画
};

type DrawSessionState = {
  session: DrawSession | null;
  setSession: (s: DrawSession) => void;
  clear: () => void;
};

export const useDrawSession = create<DrawSessionState>((set) => ({
  session: null,
  setSession: (session) => set({ session }),
  clear: () => set({ session: null }),
}));
