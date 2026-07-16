import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { debouncedSafeStorage } from "@/lib/watermark/flow-storage";
import type { WatermarkFlow } from "@lumio/shared";

/**
 * 「我的水印流程」数据层（mock 假后端，persist 本地）。
 * 卖家在编辑器「存为流程」→ 落这里；水印坊列出；套用页读取。
 * 接真实后端时：saveFlow → api.publishWatermarkFlow，本 store 只反映返回。
 * 注意：流程内素材现为 dataURL（本地持久化体积受限）；上架/交易前需转存 OSS（方案 §3 序列化契约）。
 */

type FlowsState = {
  myFlows: WatermarkFlow[];
  saveFlow: (flow: WatermarkFlow) => void;
  removeFlow: (id: string) => void;
};

export const useWatermarkFlows = create<FlowsState>()(
  persist(
    (set) => ({
      myFlows: [],
      saveFlow(flow) {
        set((s) => ({ myFlows: [flow, ...s.myFlows.filter((f) => f.id !== flow.id)] }));
      },
      removeFlow(id) {
        set((s) => ({ myFlows: s.myFlows.filter((f) => f.id !== id) }));
      },
    }),
    {
      name: "lumio-wm-flows",
      version: 1,
      storage: createJSONStorage(() => debouncedSafeStorage),
    },
  ),
);
