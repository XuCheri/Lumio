import { useState } from "react";
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  Plus,
  Trash2,
  Ungroup,
  Unlock,
  X,
} from "lucide-react-native";

import { ColorPicker } from "@/components/watermark/color-picker";
import { E } from "@/components/watermark/theme";
import { authClient } from "@/lib/http";
import { confirmDialog, notify } from "@/lib/watermark/notify";
import { bakeLayersToDataURL } from "@/lib/watermark/render-canvas";
import { useEditor, type EffectType } from "@/store/watermark-editor";
import { displayFont, softCardEdge } from "@/theme/tokens";
import {
  blendModeLabel,
  type WatermarkBlendMode,
  type WatermarkLayer,
} from "@lumio/shared";

const BASE_ID = "l-base";

const BLEND_ORDER: WatermarkBlendMode[] = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
];
export const SWATCHES = [
  "#ffffff",
  "#000000",
  "#6AB6D1",
  "#8FCBDD",
  "#86D9EA",
  "#F4C95D",
  "#FF6B6B",
  "#3FC79A",
];
const EFFECTS: { type: EffectType; label: string }[] = [
  { type: "stroke", label: "描边" },
  { type: "dropShadow", label: "投影" },
  { type: "outerGlow", label: "外发光" },
];
const FONTS = [
  { id: "sans", label: "黑体" },
  { id: "serif", label: "宋体" },
  { id: "round", label: "圆体" },
];
const EFFECT_PARAMS: Record<
  EffectType,
  { key: string; label: string; min: number; max: number }[]
> = {
  stroke: [{ key: "widthRatio", label: "粗细", min: 0, max: 0.03 }],
  dropShadow: [
    { key: "dyRatio", label: "距离", min: -0.02, max: 0.02 },
    { key: "blurRatio", label: "模糊", min: 0, max: 0.04 },
  ],
  outerGlow: [{ key: "blurRatio", label: "光晕", min: 0, max: 0.06 }],
};
const EFFECT_LABEL: Record<EffectType, string> = {
  stroke: "描边",
  dropShadow: "投影",
  outerGlow: "外发光",
};

export const CANVAS_PRESETS: {
  label: string;
  size: { w: number; h: number } | null;
}[] = [
  { label: "跟随图", size: null },
  { label: "1:1", size: { w: 1400, h: 1400 } },
  { label: "3:4", size: { w: 1050, h: 1400 } },
  { label: "4:3", size: { w: 1400, h: 1050 } },
  { label: "9:16", size: { w: 810, h: 1440 } },
  { label: "16:9", size: { w: 1440, h: 810 } },
];

function layerTypeLabel(l: WatermarkLayer): string {
  if (l.children?.length) return "编组";
  switch (l.content?.kind) {
    case "text":
      return "文字";
    case "image":
      return "图片";
    case "shape":
      return "形状";
    case "tile":
      return "平铺";
    case "paint":
      return "绘制流程";
    case "raster":
      return "图片绘制层";
    default:
      return "图层";
  }
}

export const textOf = (l: WatermarkLayer) =>
  l.content?.kind === "text"
    ? l.content
    : l.content?.kind === "tile" && l.content.unit.kind === "text"
      ? l.content.unit
      : null;

/** 无依赖手势滑杆 */
export function Slider({
  value,
  onChange,
  accent = E.accent,
  track = E.track,
}: {
  value: number;
  onChange: (v: number) => void;
  accent?: string;
  track?: string;
}) {
  const [w, setW] = useState(0);
  const set = (x: number) => {
    if (w <= 0) return;
    onChange(Math.max(0, Math.min(1, x / w)));
  };
  const pan = Gesture.Pan()
    .onBegin((e) => runOnJS(set)(e.x))
    .onUpdate((e) => runOnJS(set)(e.x));
  const pct = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` as const;
  return (
    <GestureDetector gesture={pan}>
      <View
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        style={{ height: 30, justifyContent: "center" }}
      >
        <View style={{ height: 6, borderRadius: 3, backgroundColor: track }} />
        <View
          style={{
            position: "absolute",
            left: 0,
            height: 6,
            borderRadius: 3,
            width: pct,
            backgroundColor: accent,
          }}
        />
        <View
          style={{
            position: "absolute",
            left: pct,
            width: 18,
            height: 18,
            borderRadius: 9,
            marginLeft: -9,
            backgroundColor: accent,
            borderWidth: 2,
            borderColor: "#fff",
          }}
        />
      </View>
    </GestureDetector>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text
        style={{
          fontSize: 11,
          fontWeight: "900",
          color: E.muted,
          letterSpacing: 1,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function MiniBtn({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        alignItems: "center",
        paddingVertical: 10,
        borderRadius: 12,
        backgroundColor: E.chip,
        borderWidth: 1,
        borderColor: E.border,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: "800",
          color: danger ? E.danger : E.text,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** 深色底部抽屉外壳 */
export function SheetShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 30,
      }}
    >
      <Pressable
        onPress={onClose}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.55)",
        }}
      />
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: "80%",
          backgroundColor: E.panel,
          paddingBottom: 26,
          ...softCardEdge(17),
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }}
      >
        <View style={{ alignItems: "center", paddingTop: 10 }}>
          <View
            style={{
              width: 40,
              height: 4,
              borderRadius: 2,
              backgroundColor: E.border,
            }}
          />
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 22,
            paddingVertical: 12,
          }}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: "900",
              fontFamily: displayFont,
              color: E.text,
            }}
          >
            {title}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`关闭${title}`}
          >
            <X color={E.text} size={22} />
          </Pressable>
        </View>
        {children}
      </View>
    </View>
  );
}

/** 「样式」抽屉：混合模式 / 字体 / 图层样式 / 图层运算 / 对齐 / 旋转 */
export function Inspector({
  layer,
  onClose,
}: {
  layer: WatermarkLayer;
  onClose: () => void;
}) {
  const {
    doc,
    source,
    multiSel,
    alignToCanvas,
    setBlendMode,
    setFont,
    toggleEffect,
    setEffectColor,
    setEffectParam,
    setTileParam,
    toggleClip,
    mergeLayers,
    rotateBy,
  } = useEditor();
  const tile = layer.content?.kind === "tile" ? layer.content : null;
  const alignTargets = multiSel.length ? multiSel : [layer.id];
  const isText = !!textOf(layer);
  const curFont = textOf(layer)?.fontId ?? "sans";
  const styleEffects = layer.effects.filter(
    (e): e is Extract<typeof e, { type: EffectType }> =>
      e.type === "stroke" || e.type === "dropShadow" || e.type === "outerGlow",
  );

  const hasBelow = (() => {
    const idx = doc.layers.findIndex((l) => l.id === layer.id);
    for (let i = idx - 1; i >= 0; i--)
      if (doc.layers[i].id !== BASE_ID) return true;
    return false;
  })();
  const onMerge = async () => {
    if (Platform.OS !== "web") return;
    const epoch = authClient.getEpoch();
    const idx = doc.layers.findIndex((l) => l.id === layer.id);
    let belowIdx = -1;
    for (let i = idx - 1; i >= 0; i--)
      if (doc.layers[i].id !== BASE_ID) {
        belowIdx = i;
        break;
      }
    if (belowIdx < 0) return;
    const ids = [doc.layers[belowIdx].id, layer.id];
    const size = source ?? { width: 1000, height: 1000 };
    try {
      const image = await bakeLayersToDataURL(doc, ids, {
        width: size.width,
        height: size.height,
      });
      if (authClient.getEpoch() !== epoch) return;
      mergeLayers(ids, image);
    } catch (error) {
      if (authClient.getEpoch() === epoch)
        notify(
          "无法合并",
          error instanceof Error ? error.message : "请重新读取图层后重试",
        );
    }
  };

  return (
    <SheetShell title="样式" onClose={onClose}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 22,
          paddingBottom: 8,
          gap: 16,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Section title="混合模式">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {BLEND_ORDER.map((m) => {
              const on = (layer.blendMode ?? "normal") === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setBlendMode(layer.id, m)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: on ? E.accent : E.chip,
                    borderWidth: 1,
                    borderColor: on ? E.accent : E.border,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "800",
                      color: on ? "#fff" : E.text,
                    }}
                  >
                    {blendModeLabel[m]}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Section>

        {tile && (
          <Section title="平铺参数">
            <View style={{ gap: 3 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: E.muted }}>
                角度 {Math.round(((tile.angle ?? 0) * 180) / Math.PI)}°
              </Text>
              <Slider
                value={((tile.angle ?? 0) + Math.PI / 2) / Math.PI}
                onChange={(v) =>
                  setTileParam(layer.id, { angle: (v - 0.5) * Math.PI })
                }
                accent={E.water}
              />
            </View>
            <View style={{ gap: 3 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: E.muted }}>
                横向间距
              </Text>
              <Slider
                value={((tile.gap?.x ?? 0.4) - 0.05) / 0.95}
                onChange={(v) =>
                  setTileParam(layer.id, { gapX: 0.05 + v * 0.95 })
                }
                accent={E.water}
              />
            </View>
            <View style={{ gap: 3 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: E.muted }}>
                纵向间距
              </Text>
              <Slider
                value={((tile.gap?.y ?? 0.3) - 0.05) / 0.95}
                onChange={(v) =>
                  setTileParam(layer.id, { gapY: 0.05 + v * 0.95 })
                }
                accent={E.water}
              />
            </View>
            <Pressable
              onPress={() => setTileParam(layer.id, { stagger: !tile.stagger })}
              style={{
                alignSelf: "flex-start",
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: tile.stagger ? `${E.water}33` : E.chip,
                borderWidth: 1.5,
                borderColor: tile.stagger ? E.water : E.border,
              }}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: "800",
                  color: tile.stagger ? E.water : E.text,
                }}
              >
                交错错位
              </Text>
            </Pressable>
          </Section>
        )}

        {isText && (
          <Section title="字体">
            <View style={{ flexDirection: "row", gap: 8 }}>
              {FONTS.map((f) => {
                const on = curFont === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => setFont(layer.id, f.id)}
                    style={{
                      flex: 1,
                      alignItems: "center",
                      paddingVertical: 10,
                      borderRadius: 12,
                      backgroundColor: on ? E.accent : E.chip,
                      borderWidth: 1,
                      borderColor: on ? E.accent : E.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "800",
                        color: on ? "#fff" : E.text,
                      }}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>
        )}

        <Section title="图层样式">
          <View style={{ flexDirection: "row", gap: 8 }}>
            {EFFECTS.map((e) => {
              const on = layer.effects.some((x) => x.type === e.type);
              return (
                <Pressable
                  key={e.type}
                  onPress={() => toggleEffect(layer.id, e.type)}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: on ? `${E.violet}33` : E.chip,
                    borderWidth: 1.5,
                    borderColor: on ? E.violet : E.border,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "800",
                      color: on ? E.violet : E.text,
                    }}
                  >
                    {e.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        {styleEffects.map((e) => (
          <Section key={e.type} title={`${EFFECT_LABEL[e.type]}参数`}>
            {EFFECT_PARAMS[e.type].map((p) => {
              const raw =
                (e as unknown as Record<string, number>)[p.key] ?? p.min;
              const ratio = (raw - p.min) / (p.max - p.min);
              return (
                <View key={p.key} style={{ gap: 3 }}>
                  <Text
                    style={{ fontSize: 11, fontWeight: "700", color: E.muted }}
                  >
                    {p.label}
                  </Text>
                  <Slider
                    value={ratio}
                    onChange={(v) =>
                      setEffectParam(layer.id, e.type, {
                        [p.key]: p.min + v * (p.max - p.min),
                      })
                    }
                    accent={E.violet}
                  />
                </View>
              );
            })}
            <View style={{ flexDirection: "row", gap: 7 }}>
              {SWATCHES.map((c) => {
                const on = e.color.toLowerCase() === c.toLowerCase();
                return (
                  <Pressable
                    key={c}
                    onPress={() => setEffectColor(layer.id, e.type, c)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: c,
                      borderWidth: on ? 3 : 1,
                      borderColor: on ? E.violet : E.border,
                    }}
                  />
                );
              })}
            </View>
          </Section>
        ))}

        <Section title="图层运算">
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              onPress={() => toggleClip(layer.id)}
              style={{
                flex: 1,
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: layer.clipToBelow ? `${E.water}33` : E.chip,
                borderWidth: 1.5,
                borderColor: layer.clipToBelow ? E.water : E.border,
              }}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: "800",
                  color: layer.clipToBelow ? E.water : E.text,
                }}
              >
                剪贴蒙版
              </Text>
            </Pressable>
            <Pressable
              onPress={onMerge}
              disabled={!hasBelow || Platform.OS !== "web"}
              style={{
                flex: 1,
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: E.chip,
                borderWidth: 1,
                borderColor: E.border,
                opacity: hasBelow && Platform.OS === "web" ? 1 : 0.4,
              }}
            >
              <Text
                style={{ fontSize: 12.5, fontWeight: "800", color: E.text }}
              >
                合并到下层
              </Text>
            </Pressable>
          </View>
        </Section>

        <Section
          title={
            multiSel.length ? `对齐画布（${multiSel.length} 层）` : "对齐画布"
          }
        >
          <View style={{ flexDirection: "row", gap: 6 }}>
            <MiniBtn
              label="左"
              onPress={() => alignToCanvas(alignTargets, "x", "start")}
            />
            <MiniBtn
              label="水平中"
              onPress={() => alignToCanvas(alignTargets, "x", "center")}
            />
            <MiniBtn
              label="右"
              onPress={() => alignToCanvas(alignTargets, "x", "end")}
            />
            <MiniBtn
              label="上"
              onPress={() => alignToCanvas(alignTargets, "y", "start")}
            />
            <MiniBtn
              label="垂直中"
              onPress={() => alignToCanvas(alignTargets, "y", "center")}
            />
            <MiniBtn
              label="下"
              onPress={() => alignToCanvas(alignTargets, "y", "end")}
            />
          </View>
        </Section>

        <Section title="旋转">
          <View style={{ flexDirection: "row", gap: 8 }}>
            <MiniBtn
              label="↺ 15°"
              onPress={() => rotateBy(layer.id, -Math.PI / 12)}
            />
            <MiniBtn
              label="↻ 15°"
              onPress={() => rotateBy(layer.id, Math.PI / 12)}
            />
          </View>
        </Section>
      </ScrollView>
    </SheetShell>
  );
}

/** 「颜色」抽屉：色卡 + 取色盘 */
export function ColorSheet({
  layer,
  onClose,
}: {
  layer: WatermarkLayer;
  onClose: () => void;
}) {
  const { setColor } = useEditor();
  const cur =
    textOf(layer)?.color ??
    (layer.content?.kind === "shape" ? layer.content.fill : undefined);
  return (
    <SheetShell title="颜色" onClose={onClose}>
      <View style={{ paddingHorizontal: 22, gap: 14 }}>
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {SWATCHES.map((c) => {
            const on = cur?.toLowerCase() === c.toLowerCase();
            return (
              <Pressable
                key={c}
                onPress={() => setColor(layer.id, c)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: c,
                  borderWidth: on ? 3 : 1,
                  borderColor: on ? E.accent : E.border,
                }}
              />
            );
          })}
        </View>
        <ColorPicker
          color={cur ?? "#ffffff"}
          onChange={(hex) => setColor(layer.id, hex)}
        />
      </View>
    </SheetShell>
  );
}

/** 「画布」抽屉：尺寸预设 + 换底图 + 一键清空 */
export function CanvasSheet({
  onPickBase,
  onClose,
}: {
  onPickBase: () => void;
  onClose: () => void;
}) {
  const { canvasSize, setCanvasSize, reset } = useEditor();
  const onClear = async () => {
    const epoch = authClient.getEpoch();
    const ok = await confirmDialog(
      "清空画布",
      "将移除目标图和全部图层，重新开始。\n已保存的流程和模板不受影响。",
      "清空",
    );
    if (!ok || authClient.getEpoch() !== epoch) return;
    reset();
    onClose();
  };
  return (
    <SheetShell title="画布" onClose={onClose}>
      <View style={{ paddingHorizontal: 22, gap: 16 }}>
        <Section title="画布尺寸">
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {CANVAS_PRESETS.map((p) => {
              const on = p.size
                ? !!canvasSize &&
                  Math.abs(p.size.w / p.size.h - canvasSize.w / canvasSize.h) <
                    0.01
                : !canvasSize;
              return (
                <Pressable
                  key={p.label}
                  onPress={() => setCanvasSize(p.size)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 12,
                    backgroundColor: on ? E.accent : E.chip,
                    borderWidth: 1,
                    borderColor: on ? E.accent : E.border,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "800",
                      color: on ? "#fff" : E.text,
                    }}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Section>
        <Pressable
          onPress={() => {
            onPickBase();
            onClose();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingVertical: 12,
            borderRadius: 14,
            backgroundColor: E.chip,
            borderWidth: 1,
            borderColor: E.border,
          }}
        >
          <ImagePlus color={E.text} size={18} />
          <Text style={{ fontSize: 14, fontWeight: "800", color: E.text }}>
            更换目标图
          </Text>
        </Pressable>
        <View style={{ gap: 6 }}>
          <Pressable
            onPress={onClear}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              paddingVertical: 12,
              borderRadius: 14,
              backgroundColor: `${E.danger}1A`,
              borderWidth: 1.5,
              borderColor: E.danger,
            }}
          >
            <Eraser color={E.danger} size={18} />
            <Text style={{ fontSize: 14, fontWeight: "800", color: E.danger }}>
              清空画布，重新开始
            </Text>
          </Pressable>
          <Text
            style={{
              fontSize: 11,
              fontWeight: "600",
              color: E.muted,
              textAlign: "center",
            }}
          >
            已保存的流程、模板不会被删除
          </Text>
        </View>
      </View>
    </SheetShell>
  );
}

/** 「图层」抽屉：显隐 / 锁定 / 排序 / 多选编组 / 复制删除 / 新建彩色层 */
export function LayerPanel({ onClose }: { onClose: () => void }) {
  const {
    doc,
    selectedId,
    multiSel,
    addFill,
    select,
    toggleMulti,
    clearMulti,
    groupSelected,
    ungroup,
    toggleHidden,
    toggleLocked,
    moveLayer,
    duplicate,
    remove,
    reset,
  } = useEditor();
  const onClearAll = async () => {
    const epoch = authClient.getEpoch();
    const ok = await confirmDialog(
      "清空画布",
      "将移除目标图和全部图层，重新开始。\n已保存的流程和模板不受影响。",
      "清空",
    );
    if (!ok || authClient.getEpoch() !== epoch) return;
    reset();
    onClose();
  };
  const ordered = [...doc.layers].reverse();

  return (
    <SheetShell title="图层" onClose={onClose}>
      <View
        style={{
          flexDirection: "row",
          gap: 10,
          paddingHorizontal: 22,
          paddingBottom: 10,
        }}
      >
        <Pressable
          onPress={() => addFill(E.accent)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 12,
            backgroundColor: E.chip,
            borderWidth: 1,
            borderColor: E.border,
          }}
        >
          <Plus color={E.accent} size={15} />
          <Text style={{ fontSize: 12.5, fontWeight: "800", color: E.accent }}>
            彩色层
          </Text>
        </Pressable>
        {multiSel.length >= 2 ? (
          <>
            <Pressable
              onPress={groupSelected}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 12,
                backgroundColor: E.accent,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
                编组所选 ({multiSel.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={clearMulti}
              style={{
                paddingHorizontal: 14,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 12,
                borderWidth: 1,
                borderColor: E.border,
              }}
            >
              <Text style={{ color: E.text, fontWeight: "800", fontSize: 13 }}>
                清除
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={onClearAll}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: `${E.danger}1A`,
                borderWidth: 1,
                borderColor: E.danger,
              }}
            >
              <Eraser color={E.danger} size={14} />
              <Text
                style={{ fontSize: 12.5, fontWeight: "800", color: E.danger }}
              >
                清空画布
              </Text>
            </Pressable>
          </>
        )}
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 14,
          paddingBottom: 12,
          gap: 6,
        }}
      >
        {ordered.map((l) => {
          const sel = l.id === selectedId;
          const isBase = l.id === BASE_ID;
          return (
            <Pressable
              key={l.id}
              onPress={() => {
                select(l.id);
                onClose();
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                padding: 9,
                borderRadius: 12,
                backgroundColor: sel ? `${E.accent}26` : E.chip,
                borderWidth: 1.5,
                borderColor: sel ? E.accent : E.border,
              }}
            >
              {!isBase && (
                <Pressable
                  onPress={() => toggleMulti(l.id)}
                  hitSlop={6}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 5,
                    borderWidth: 2,
                    borderColor: multiSel.includes(l.id) ? E.accent : E.border,
                    backgroundColor: multiSel.includes(l.id)
                      ? E.accent
                      : "transparent",
                  }}
                />
              )}
              <Pressable
                onPress={() => toggleHidden(l.id)}
                style={{ padding: 6 }}
              >
                {l.hidden ? (
                  <EyeOff color={E.muted} size={18} />
                ) : (
                  <Eye color={E.text} size={18} />
                )}
              </Pressable>
              <Pressable
                onPress={() => toggleLocked(l.id)}
                style={{ padding: 6 }}
                disabled={isBase}
              >
                {l.locked ? (
                  <Lock color={isBase ? E.muted : E.accent} size={16} />
                ) : (
                  <Unlock color={E.muted} size={16} />
                )}
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 13.5, fontWeight: "800", color: E.text }}
                >
                  {l.name ?? layerTypeLabel(l)}
                </Text>
                <Text
                  style={{ fontSize: 10.5, fontWeight: "700", color: E.muted }}
                >
                  {layerTypeLabel(l)} · {Math.round((l.opacity ?? 1) * 100)}%
                </Text>
              </View>
              {!isBase && (
                <>
                  {l.children?.length ? (
                    <Pressable
                      onPress={() => ungroup(l.id)}
                      style={{ padding: 6 }}
                    >
                      <Ungroup color={E.muted} size={16} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => moveLayer(l.id, "up")}
                    style={{ padding: 6 }}
                  >
                    <ChevronUp color={E.muted} size={18} />
                  </Pressable>
                  <Pressable
                    onPress={() => moveLayer(l.id, "down")}
                    style={{ padding: 6 }}
                  >
                    <ChevronDown color={E.muted} size={18} />
                  </Pressable>
                  <Pressable
                    onPress={() => duplicate(l.id)}
                    style={{ padding: 6 }}
                  >
                    <Copy color={E.muted} size={16} />
                  </Pressable>
                  <Pressable
                    onPress={() => remove(l.id)}
                    style={{ padding: 6 }}
                  >
                    <Trash2 color={E.danger} size={16} />
                  </Pressable>
                </>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </SheetShell>
  );
}
