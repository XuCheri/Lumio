import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { WatermarkPaintContent, type WatermarkBlendMode, type WatermarkDoc, type WatermarkLayer, type WatermarkLayerEffect } from "@lumio/shared";

import { debouncedSafeStorage } from "@/lib/watermark/flow-storage";
import { accountEditorStorage, restoreAccountEditor } from "@/lib/watermark/account-editor-storage";
import { USE_REAL_API } from "@/lib/http";
import { schema } from "@lumio/shared";
import type { PickedImage } from "@/lib/watermark/pick-image";

export type EffectType = "stroke" | "dropShadow" | "outerGlow";

/** 图层样式默认参数（尺寸量均相对短边归一化） */
const DEFAULT_EFFECTS: Record<EffectType, WatermarkLayerEffect> = {
  stroke: { type: "stroke", color: "#000000", widthRatio: 0.005 },
  dropShadow: { type: "dropShadow", color: "#00000080", dxRatio: 0, dyRatio: 0.005, blurRatio: 0.012 },
  outerGlow: { type: "outerGlow", color: "#ffffff", blurRatio: 0.025 },
};

/**
 * 水印编辑器有状态数据层；正式模式的编辑备份按已确认账号隔离。
 * doc = 声明式图层树（归一化坐标）；预览/导出都对它跑 solve()。
 * 撤销/重做用 doc 快照栈；手势结束才提交一条历史（非每帧）。
 * 正式云端保存由 cloud-drafts 完成；这里保留当前设备的编辑备份与撤销历史。
 */

const HISTORY_MAX = 50;
const BASE_ID = "l-base";

let seq = 0;
const newId = (p: string) => `${p}-${Date.now().toString(36)}-${++seq}`;

const EMPTY_DOC: WatermarkDoc = { schemaVersion: 1, canvas: {}, layers: [] };

function baseLayer(uri: string): WatermarkLayer {
  return {
    id: BASE_ID,
    name: "目标图",
    transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 1, rotation: 0 },
    opacity: 1,
    blendMode: "normal",
    effects: [],
    clipToBelow: false,
    locked: true,
    hidden: false,
    content: { kind: "image", assetRef: uri },
  };
}

function textLayer(text: string): WatermarkLayer {
  return {
    id: newId("l-text"),
    name: "文字",
    transform: { parentAnchor: { x: 0.5, y: 0.5 }, selfAnchor: { x: 0.5, y: 0.5 }, offset: { x: 0, y: 0 }, sizeMode: "shorter_edge", sizeRatio: 1, rotation: 0 },
    opacity: 1,
    blendMode: "normal",
    effects: [{ type: "dropShadow", color: "#00000066", dxRatio: 0, dyRatio: 0.004, blurRatio: 0.008 }],
    clipToBelow: false,
    locked: false,
    hidden: false,
    content: { kind: "text", text, fontId: "sans", fontSizeRatio: 0.08, color: "#ffffff", letterSpacing: 0 },
  };
}

function imageLayer(img: PickedImage): WatermarkLayer {
  return {
    id: newId("l-img"),
    name: "图片",
    transform: { parentAnchor: { x: 0.5, y: 0.5 }, selfAnchor: { x: 0.5, y: 0.5 }, offset: { x: 0, y: 0 }, sizeMode: "shorter_edge", sizeRatio: 0.35, rotation: 0 },
    opacity: 1,
    blendMode: "normal",
    effects: [],
    clipToBelow: false,
    locked: false,
    hidden: false,
    content: { kind: "image", assetRef: img.uri, aspectRatio: img.height > 0 ? img.width / img.height : 1 },
  };
}

function tileLayer(text: string): WatermarkLayer {
  return {
    id: newId("l-tile"),
    name: "平铺水印",
    transform: { parentAnchor: { x: 0.5, y: 0.5 }, selfAnchor: { x: 0.5, y: 0.5 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 0.12, rotation: 0 },
    opacity: 0.16,
    blendMode: "normal",
    effects: [],
    clipToBelow: false,
    locked: false,
    hidden: false,
    content: { kind: "tile", unit: { kind: "text", text, fontId: "sans", fontSizeRatio: 0.045, color: "#ffffff", letterSpacing: 0.02 }, angle: -Math.PI / 6, gap: { x: 0.42, y: 0.32 }, stagger: true },
  };
}

function shapeLayer(shape: "rect" | "circle"): WatermarkLayer {
  return {
    id: newId("l-shape"),
    name: shape === "circle" ? "圆形" : "矩形",
    transform: { parentAnchor: { x: 0.5, y: 0.5 }, selfAnchor: { x: 0.5, y: 0.5 }, offset: { x: 0, y: 0 }, sizeMode: "shorter_edge", sizeRatio: 0.4, rotation: 0 },
    opacity: 1,
    blendMode: "normal",
    effects: [],
    clipToBelow: false,
    locked: false,
    hidden: false,
    content: { kind: "shape", shape, fill: "#FF5C90" },
  };
}

function fillLayer(color: string): WatermarkLayer {
  return {
    id: newId("l-fill"),
    name: "彩色图层",
    transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 1, rotation: 0 },
    opacity: 1,
    blendMode: "normal",
    effects: [],
    clipToBelow: false,
    locked: false,
    hidden: false,
    content: { kind: "shape", shape: "rect", fill: color },
  };
}

function rasterLayer(dataUrl: string, w: number, h: number): WatermarkLayer {
  return {
    id: newId("l-raster"),
    name: "绘制层",
    transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 1, rotation: 0 },
    opacity: 1,
    blendMode: "normal",
    effects: [],
    clipToBelow: false,
    locked: false,
    hidden: false,
    content: { kind: "raster", assetRef: dataUrl, authoredWidth: w, authoredHeight: h, alphaLocked: false },
  };
}

// 图层树工具：编组后子层在 children 里，所有按 id 的查找/修改/删除必须递归（审查 bug：只遍历顶层导致子层操作静默失效）
function mapLayerIn(layers: WatermarkLayer[], id: string, fn: (l: WatermarkLayer) => WatermarkLayer): WatermarkLayer[] {
  return layers.map((l) => {
    if (l.id === id) return fn(l);
    if (l.children?.length) return { ...l, children: mapLayerIn(l.children, id, fn) };
    return l;
  });
}

function mapLayer(doc: WatermarkDoc, id: string, fn: (l: WatermarkLayer) => WatermarkLayer): WatermarkDoc {
  return { ...doc, layers: mapLayerIn(doc.layers, id, fn) };
}

/** 递归按 id 找图层（含编组子层）。编辑器选中态查找也用它。 */
export function findLayer(layers: WatermarkLayer[], id: string): WatermarkLayer | null {
  for (const l of layers) {
    if (l.id === id) return l;
    if (l.children?.length) {
      const hit = findLayer(l.children, id);
      if (hit) return hit;
    }
  }
  return null;
}

function removeLayerIn(layers: WatermarkLayer[], id: string): WatermarkLayer[] {
  return layers.filter((l) => l.id !== id).map((l) => (l.children?.length ? { ...l, children: removeLayerIn(l.children, id) } : l));
}

/** 深拷贝图层并重新生成 id（复制编组时避免与原组共享 children/重复 id） */
function cloneLayer(l: WatermarkLayer): WatermarkLayer {
  return {
    ...l,
    id: newId("l-copy"),
    transform: { ...l.transform },
    effects: l.effects.map((e) => ({ ...e })),
    children: l.children?.map(cloneLayer),
  };
}

export interface EditorState {
  doc: WatermarkDoc;
  source: PickedImage | null;
  selectedId: string | null;
  multiSel: string[];
  /** 自定义画布尺寸（null=跟随底图宽高比）。影响预览宽高比与导出分辨率 */
  canvasSize: { w: number; h: number } | null;
  past: WatermarkDoc[];
  future: WatermarkDoc[];

  setSource: (img: PickedImage) => void;
  setCanvasSize: (size: { w: number; h: number } | null) => void;
  loadDoc: (doc: WatermarkDoc) => void;
  addText: (text?: string) => void;
  addImage: (img: PickedImage) => void;
  addTile: (text?: string) => void;
  addShape: (shape: "rect" | "circle") => void;
  addFill: (color: string) => void;
  addRasterLayer: (dataUrl: string, w: number, h: number) => string;
  updateRaster: (id: string, dataUrl: string) => void;
  savePaint: (content: WatermarkPaintContent, id?: string) => void;
  setText: (id: string, text: string) => void;
  setColor: (id: string, color: string) => void;
  nudge: (id: string, dxNorm: number, dyNorm: number) => void;
  alignToCanvas: (ids: string[], axis: "x" | "y", pos: "start" | "center" | "end") => void;
  setOpacity: (id: string, opacity: number) => void;
  scaleBy: (id: string, factor: number) => void;
  setScale: (id: string, ratio: number) => void;
  setTileParam: (id: string, patch: { angle?: number; gapX?: number; gapY?: number; stagger?: boolean }) => void;
  rotateBy: (id: string, deltaRad: number) => void;
  setBlendMode: (id: string, blendMode: WatermarkBlendMode) => void;
  setFont: (id: string, fontId: string) => void;
  toggleEffect: (id: string, type: EffectType) => void;
  setEffectColor: (id: string, type: EffectType, color: string) => void;
  setEffectParam: (id: string, type: EffectType, patch: Record<string, number>) => void;
  toggleHidden: (id: string) => void;
  toggleLocked: (id: string) => void;
  toggleClip: (id: string) => void;
  moveLayer: (id: string, dir: "up" | "down") => void;
  mergeLayers: (ids: string[], dataUrl: string) => void;
  toggleMulti: (id: string) => void;
  setMulti: (ids: string[]) => void;
  clearMulti: () => void;
  groupSelected: () => void;
  ungroup: (id: string) => void;
  select: (id: string | null) => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
}

export const useEditor = create<EditorState>()(
  persist(
    (set, get) => {
  /**
   * 提交历史 + 应用 doc 变更。
   * coalesceKey：滑杆/取色盘/打字这类高频连续变更传同一个 key，800ms 内合并为一条历史
   * （否则拖一次滑杆 = 60 条 commit，直接把 HISTORY_MAX=50 的撤销栈整个冲掉——审查 high bug）。
   */
  let lastCoalesceKey: string | null = null;
  let lastCommitAt = 0;
  const COALESCE_MS = 800;
  const commit = (producer: (doc: WatermarkDoc) => WatermarkDoc, extra?: Partial<EditorState>, coalesceKey?: string) =>
    set((s) => {
      const now = Date.now();
      const coalesce = !!coalesceKey && coalesceKey === lastCoalesceKey && now - lastCommitAt < COALESCE_MS;
      lastCoalesceKey = coalesceKey ?? null;
      lastCommitAt = now;
      return { doc: producer(s.doc), past: coalesce ? s.past : [...s.past, s.doc].slice(-HISTORY_MAX), future: [], ...extra };
    });

  return {
    doc: EMPTY_DOC,
    source: null,
    selectedId: null,
    multiSel: [],
    canvasSize: null,
    past: [],
    future: [],

    setSource(img) {
      commit(
        (doc) => ({ ...doc, layers: [baseLayer(img.uri), ...doc.layers.filter((l) => l.id !== BASE_ID)] }),
        { source: img },
      );
    },

    setCanvasSize(size) {
      set({ canvasSize: size });
    },

    loadDoc(doc) {
      set((s) => ({ doc, past: [...s.past, s.doc].slice(-HISTORY_MAX), future: [], selectedId: null }));
    },

    addText(text = "双击编辑") {
      const layer = textLayer(text);
      commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
    },

    addImage(img) {
      const layer = imageLayer(img);
      commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
    },

    addTile(text = "@我的ID") {
      const layer = tileLayer(text);
      commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
    },

    addShape(shape) {
      const layer = shapeLayer(shape);
      commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
    },

    addFill(color) {
      const layer = fillLayer(color);
      commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
    },

    addRasterLayer(dataUrl, w, h) {
      const layer = rasterLayer(dataUrl, w, h);
      commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
      return layer.id;
    },

    updateRaster(id, dataUrl) {
      commit((doc) => mapLayer(doc, id, (l) => (l.content?.kind === "raster" ? { ...l, content: { ...l.content, assetRef: dataUrl } } : l)));
    },

    savePaint(value, id) {
      const content = WatermarkPaintContent.parse(value);
      if (id) {
        const current = findLayer(get().doc.layers, id);
        if (!current || current.locked || !["paint", "raster"].includes(current.content?.kind ?? ""))
          throw new Error("绘制图层已更改，请重新打开画笔");
        commit((doc) => mapLayer(doc, id, (l) => ({ ...l, content })));
      } else {
        const layer = { ...rasterLayer("", content.authoredWidth, content.authoredHeight), id: newId("l-paint"), content };
        commit((doc) => ({ ...doc, layers: [...doc.layers, layer] }), { selectedId: layer.id });
      }
    },

    setText(id, text) {
      commit(
        (doc) =>
          mapLayer(doc, id, (l) => {
            if (l.content?.kind === "text") return { ...l, content: { ...l.content, text, lines: undefined } };
            if (l.content?.kind === "tile" && l.content.unit.kind === "text")
              return { ...l, content: { ...l.content, unit: { ...l.content.unit, text, lines: undefined } } };
            return l;
          }),
        undefined,
        `text:${id}`,
      );
    },

    setColor(id, color) {
      commit(
        (doc) =>
          mapLayer(doc, id, (l) => {
            if (l.content?.kind === "text") return { ...l, content: { ...l.content, color } };
            if (l.content?.kind === "shape") return { ...l, content: { ...l.content, fill: color } };
            if (l.content?.kind === "tile" && l.content.unit.kind === "text")
              return { ...l, content: { ...l.content, unit: { ...l.content.unit, color } } };
            return l;
          }),
        undefined,
        `color:${id}`,
      );
    },

    nudge(id, dxNorm, dyNorm) {
      commit((doc) =>
        mapLayer(doc, id, (l) => ({
          ...l,
          transform: { ...l.transform, offset: { x: l.transform.offset.x + dxNorm, y: l.transform.offset.y + dyNorm } },
        })),
      );
    },

    alignToCanvas(ids, axis, pos) {
      const anchor = pos === "start" ? 0 : pos === "center" ? 0.5 : 1;
      const set = new Set(ids);
      commit((doc) => ({
        ...doc,
        layers: doc.layers.map((l) => {
          if (!set.has(l.id) || l.id === BASE_ID) return l;
          const tf = l.transform;
          return {
            ...l,
            transform: {
              ...tf,
              parentAnchor: axis === "x" ? { ...tf.parentAnchor, x: anchor } : { ...tf.parentAnchor, y: anchor },
              selfAnchor: axis === "x" ? { ...tf.selfAnchor, x: anchor } : { ...tf.selfAnchor, y: anchor },
              offset: axis === "x" ? { ...tf.offset, x: 0 } : { ...tf.offset, y: 0 },
            },
          };
        }),
      }));
    },

    setOpacity(id, opacity) {
      const o = Math.max(0, Math.min(1, opacity));
      commit((doc) => mapLayer(doc, id, (l) => ({ ...l, opacity: o })), undefined, `op:${id}`);
    },

    scaleBy(id, factor) {
      commit((doc) =>
        mapLayer(doc, id, (l) => {
          if (l.content?.kind === "text") {
            return { ...l, content: { ...l.content, fontSizeRatio: Math.max(0.01, l.content.fontSizeRatio * factor) } };
          }
          // 平铺文字单元的字号在 unit.fontSizeRatio（solve 如此消费），写 transform.sizeRatio 无效
          if (l.content?.kind === "tile" && l.content.unit.kind === "text") {
            return { ...l, content: { ...l.content, unit: { ...l.content.unit, fontSizeRatio: Math.max(0.01, l.content.unit.fontSizeRatio * factor) } } };
          }
          return { ...l, transform: { ...l.transform, sizeRatio: Math.max(0.02, l.transform.sizeRatio * factor) } };
        }),
      );
    },

    setScale(id, ratio) {
      commit((doc) =>
        mapLayer(doc, id, (l) => {
          if (l.content?.kind === "text") return { ...l, content: { ...l.content, fontSizeRatio: Math.max(0.005, ratio) } };
          if (l.content?.kind === "tile" && l.content.unit.kind === "text") {
            return { ...l, content: { ...l.content, unit: { ...l.content.unit, fontSizeRatio: Math.max(0.005, ratio) } } };
          }
          return { ...l, transform: { ...l.transform, sizeRatio: Math.max(0.02, ratio) } };
        }),
        undefined,
        `scale:${id}`,
      );
    },

    setTileParam(id, patch) {
      commit((doc) =>
        mapLayer(doc, id, (l) =>
          l.content?.kind === "tile"
            ? {
                ...l,
                content: {
                  ...l.content,
                  angle: patch.angle ?? l.content.angle,
                  gap: { x: patch.gapX ?? l.content.gap.x, y: patch.gapY ?? l.content.gap.y },
                  stagger: patch.stagger ?? l.content.stagger,
                },
              }
            : l,
        ),
        undefined,
        `tile:${id}`,
      );
    },

    rotateBy(id, deltaRad) {
      commit((doc) => mapLayer(doc, id, (l) => ({ ...l, transform: { ...l.transform, rotation: l.transform.rotation + deltaRad } })));
    },

    setBlendMode(id, blendMode) {
      commit((doc) => mapLayer(doc, id, (l) => ({ ...l, blendMode })));
    },

    setFont(id, fontId) {
      commit((doc) =>
        mapLayer(doc, id, (l) => {
          if (l.content?.kind === "text") return { ...l, content: { ...l.content, fontId } };
          if (l.content?.kind === "tile" && l.content.unit.kind === "text") return { ...l, content: { ...l.content, unit: { ...l.content.unit, fontId } } };
          return l;
        }),
      );
    },

    setEffectParam(id, type, patch) {
      commit(
        (doc) => mapLayer(doc, id, (l) => ({ ...l, effects: l.effects.map((e) => (e.type === type ? ({ ...e, ...patch } as WatermarkLayerEffect) : e)) })),
        undefined,
        `fx:${id}:${type}`,
      );
    },

    toggleEffect(id, type) {
      commit((doc) =>
        mapLayer(doc, id, (l) => {
          const has = l.effects.some((e) => e.type === type);
          return { ...l, effects: has ? l.effects.filter((e) => e.type !== type) : [...l.effects, DEFAULT_EFFECTS[type]] };
        }),
      );
    },

    setEffectColor(id, type, color) {
      commit(
        (doc) => mapLayer(doc, id, (l) => ({ ...l, effects: l.effects.map((e) => (e.type === type ? { ...e, color } : e)) })),
        undefined,
        `fxc:${id}:${type}`,
      );
    },

    toggleHidden(id) {
      commit((doc) => mapLayer(doc, id, (l) => ({ ...l, hidden: !l.hidden })));
    },

    toggleLocked(id) {
      commit((doc) => mapLayer(doc, id, (l) => ({ ...l, locked: !l.locked })));
    },

    toggleClip(id) {
      commit((doc) => mapLayer(doc, id, (l) => ({ ...l, clipToBelow: !l.clipToBelow })));
    },

    mergeLayers(ids, dataUrl) {
      const removed = new Set(ids);
      commit(
        (doc) => {
          const minIdx = Math.min(...ids.map((id) => doc.layers.findIndex((l) => l.id === id)).filter((i) => i >= 0));
          const before = doc.layers.slice(0, minIdx).filter((l) => !removed.has(l.id)).length;
          const kept = doc.layers.filter((l) => !removed.has(l.id));
          const merged: WatermarkLayer = {
            id: newId("l-merged"),
            name: "合并层",
            transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 1, rotation: 0 },
            opacity: 1,
            blendMode: "normal",
            effects: [],
            clipToBelow: false,
            locked: false,
            hidden: false,
            content: { kind: "image", assetRef: dataUrl },
          };
          kept.splice(before, 0, merged);
          return { ...doc, layers: kept };
        },
        { selectedId: null },
      );
    },

    toggleMulti(id) {
      set((s) => ({ multiSel: s.multiSel.includes(id) ? s.multiSel.filter((x) => x !== id) : [...s.multiSel, id] }));
    },

    setMulti(ids) {
      set({ multiSel: ids });
    },

    clearMulti() {
      set({ multiSel: [] });
    },

    groupSelected() {
      const ids = get().multiSel.filter((id) => id !== BASE_ID);
      if (ids.length < 2) return;
      const removed = new Set(ids);
      commit(
        (doc) => {
          const children = doc.layers.filter((l) => removed.has(l.id));
          const minIdx = Math.min(...ids.map((id) => doc.layers.findIndex((l) => l.id === id)));
          const before = doc.layers.slice(0, minIdx).filter((l) => !removed.has(l.id)).length;
          const kept = doc.layers.filter((l) => !removed.has(l.id));
          const group: WatermarkLayer = {
            id: newId("l-group"),
            name: "编组",
            transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 1, rotation: 0 },
            opacity: 1,
            blendMode: "normal",
            effects: [],
            clipToBelow: false,
            locked: false,
            hidden: false,
            children,
          };
          kept.splice(before, 0, group);
          return { ...doc, layers: kept };
        },
        { multiSel: [], selectedId: null },
      );
    },

    ungroup(id) {
      commit(
        (doc) => {
          const idx = doc.layers.findIndex((l) => l.id === id);
          const kids = doc.layers[idx]?.children;
          if (idx < 0 || !kids?.length) return doc;
          return { ...doc, layers: [...doc.layers.slice(0, idx), ...kids, ...doc.layers.slice(idx + 1)] };
        },
        { selectedId: null },
      );
    },

    moveLayer(id, dir) {
      commit((doc) => {
        const i = doc.layers.findIndex((l) => l.id === id);
        if (i < 0) return doc;
        const j = dir === "up" ? i + 1 : i - 1;
        if (j < 0 || j >= doc.layers.length) return doc;
        if (doc.layers[i].id === BASE_ID || doc.layers[j].id === BASE_ID) return doc; // 底图钉在最底
        const layers = doc.layers.slice();
        [layers[i], layers[j]] = [layers[j], layers[i]];
        return { ...doc, layers };
      });
    },

    select(id) {
      set({ selectedId: id });
    },

    remove(id) {
      commit((doc) => ({ ...doc, layers: removeLayerIn(doc.layers, id) }), {
        selectedId: get().selectedId === id ? null : get().selectedId,
        multiSel: get().multiSel.filter((x) => x !== id),
      });
    },

    duplicate(id) {
      const src = findLayer(get().doc.layers, id);
      if (!src || src.id === BASE_ID) return;
      // 原位复制（客户反馈：复制不应移位）；深拷贝并重生成 id（编组共享 children 会导致重复 key）
      const copy = cloneLayer(src);
      commit((doc) => ({ ...doc, layers: [...doc.layers, copy] }), { selectedId: copy.id });
    },

    undo() {
      set((s) => {
        if (!s.past.length) return {};
        const prev = s.past[s.past.length - 1];
        return { doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future].slice(0, HISTORY_MAX) };
      });
    },

    redo() {
      set((s) => {
        if (!s.future.length) return {};
        const next = s.future[0];
        return { doc: next, past: [...s.past, s.doc].slice(-HISTORY_MAX), future: s.future.slice(1) };
      });
    },

    reset() {
      set({ doc: EMPTY_DOC, source: null, selectedId: null, multiSel: [], canvasSize: null, past: [], future: [] });
    },
  };
    },
    {
      name: "lumio-wm-editor",
      version: 1,
      storage: createJSONStorage(() => USE_REAL_API ? accountEditorStorage : debouncedSafeStorage),
      skipHydration: USE_REAL_API,
      partialize: (s) => ({ doc: s.doc, source: s.source, selectedId: s.selectedId, canvasSize: s.canvasSize }),
    },
  ),
);

export const useEditorAccount = create<{
  userId: string | null;
  ready: boolean;
}>(() => ({ userId: null, ready: !USE_REAL_API }));
export async function bindEditorAccount(userId: string | null) {
  useEditorAccount.setState({ userId, ready: false });
  await restoreAccountEditor(
    userId,
    () => useEditor.getState().reset(),
    (value) => {
      if (!value || typeof value !== "object") return;
      const saved = value as Pick<EditorState, "doc" | "source" | "canvasSize">;
      const parsed = schema.WatermarkDoc.safeParse(saved.doc);
      if (!parsed.success) return;
      const source =
        saved.source &&
        typeof saved.source.uri === "string" &&
        /^(data:image\/|file:|content:)/.test(saved.source.uri) &&
        Number.isFinite(saved.source.width) &&
        Number.isFinite(saved.source.height)
          ? saved.source
          : null;
      const canvasSize =
        saved.canvasSize &&
        saved.canvasSize.w > 0 &&
        saved.canvasSize.h > 0 &&
        saved.canvasSize.w <= 12000 &&
        saved.canvasSize.h <= 12000
          ? saved.canvasSize
          : null;
      useEditor.setState({ doc: parsed.data, source, canvasSize });
    },
    () => useEditorAccount.setState({ ready: true }),
  );
}
