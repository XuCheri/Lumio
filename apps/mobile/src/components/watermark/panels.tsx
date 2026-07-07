import { useState } from "react";
import { LayoutChangeEvent, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { ChevronDown, ChevronUp, Copy, Eye, EyeOff, Lock, Plus, Trash2, Ungroup, Unlock, X } from "lucide-react-native";

import { GlassCard } from "@/components/kit";
import { ColorPicker } from "@/components/watermark/color-picker";
import { bakeLayersToDataURL } from "@/lib/watermark/render-canvas";
import { useEditor, type EffectType } from "@/store/watermark-editor";
import { useTokens } from "@/theme/tokens";
import { blendModeLabel, type WatermarkBlendMode, type WatermarkLayer } from "@lumio/shared";

const BASE_ID = "l-base";

const BLEND_ORDER: WatermarkBlendMode[] = [
  "normal", "multiply", "screen", "overlay", "darken", "lighten",
  "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion",
  "hue", "saturation", "color", "luminosity",
];
const SWATCHES = ["#ffffff", "#000000", "#FF5C90", "#B79CF5", "#57D3DE", "#F4C95D", "#FF6B6B", "#3FC79A"];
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
/** 每种图层样式可调的数值参数（值为「相对短边归一化」，滑杆映射到该区间） */
const EFFECT_PARAMS: Record<EffectType, { key: string; label: string; min: number; max: number }[]> = {
  stroke: [{ key: "widthRatio", label: "粗细", min: 0, max: 0.03 }],
  dropShadow: [
    { key: "dyRatio", label: "距离", min: -0.02, max: 0.02 },
    { key: "blurRatio", label: "模糊", min: 0, max: 0.04 },
  ],
  outerGlow: [{ key: "blurRatio", label: "光晕", min: 0, max: 0.06 }],
};
const EFFECT_LABEL: Record<EffectType, string> = { stroke: "描边", dropShadow: "投影", outerGlow: "外发光" };

function layerTypeLabel(l: WatermarkLayer): string {
  if (l.children?.length) return "编组";
  switch (l.content?.kind) {
    case "text": return "文字";
    case "image": return "图片";
    case "shape": return "形状";
    case "tile": return "平铺";
    default: return "图层";
  }
}

/** 无依赖手势滑杆 */
function Slider({ value, onChange, accent, track }: { value: number; onChange: (v: number) => void; accent: string; track: string }) {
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
      <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height: 30, justifyContent: "center" }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: track }} />
        <View style={{ position: "absolute", left: 0, height: 6, borderRadius: 3, width: pct, backgroundColor: accent }} />
        <View style={{ position: "absolute", left: pct, width: 18, height: 18, borderRadius: 9, marginLeft: -9, backgroundColor: accent, borderWidth: 2, borderColor: "#fff" }} />
      </View>
    </GestureDetector>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTokens();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 11, fontWeight: "900", color: t.soft, letterSpacing: 1 }}>{title}</Text>
      {children}
    </View>
  );
}

/** 选中图层属性检查器（PS 风：混合模式 / 不透明度 / 颜色 / 图层样式 / 变换） */
export function Inspector({ layer }: { layer: WatermarkLayer }) {
  const t = useTokens();
  const { doc, source, multiSel, alignToCanvas, setBlendMode, setOpacity, setColor, setText, setFont, toggleEffect, setEffectColor, setEffectParam, toggleClip, mergeLayers, scaleBy, setScale, rotateBy, duplicate, remove } = useEditor();
  const alignTargets = multiSel.length ? multiSel : [layer.id];

  const onMerge = async () => {
    if (Platform.OS !== "web") return;
    const idx = doc.layers.findIndex((l) => l.id === layer.id);
    let belowIdx = -1;
    for (let i = idx - 1; i >= 0; i--) if (doc.layers[i].id !== BASE_ID) { belowIdx = i; break; }
    if (belowIdx < 0) return;
    const ids = [doc.layers[belowIdx].id, layer.id];
    const size = source ?? { width: 1000, height: 1000 };
    try {
      const url = await bakeLayersToDataURL(doc, ids, { width: size.width, height: size.height });
      mergeLayers(ids, url);
    } catch {
      /* 忽略：缺图等 */
    }
  };
  const hasBelow = (() => {
    const idx = doc.layers.findIndex((l) => l.id === layer.id);
    for (let i = idx - 1; i >= 0; i--) if (doc.layers[i].id !== BASE_ID) return true;
    return false;
  })();
  const textContent = layer.content?.kind === "text" ? layer.content : layer.content?.kind === "tile" && layer.content.unit.kind === "text" ? layer.content.unit : null;
  const isText = !!textContent;
  // 大小倍率拉条（客户反馈：拉条比多次点放大/缩小方便）
  const sizeMin = isText ? 0.01 : 0.05;
  const sizeMax = isText ? 0.4 : 2;
  const curSize = textContent ? textContent.fontSizeRatio : layer.transform.sizeRatio;
  const sizeVal = Math.max(0, Math.min(1, (curSize - sizeMin) / (sizeMax - sizeMin)));
  const isShape = layer.content?.kind === "shape";
  const curColor = textContent ? textContent.color : layer.content?.kind === "shape" ? layer.content.fill : undefined;
  const curText = textContent ? textContent.text : "";
  const curFont = textContent ? textContent.fontId : "sans";
  const styleEffects = layer.effects.filter((e): e is Extract<typeof e, { type: EffectType }> => e.type === "stroke" || e.type === "dropShadow" || e.type === "outerGlow");

  return (
    <GlassCard style={{ marginHorizontal: 12, marginBottom: 8, maxHeight: 300 }}>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {isText && (
          <Section title="文字">
            <TextInput
              value={curText}
              onChangeText={(v) => setText(layer.id, v)}
              placeholder="输入文字"
              placeholderTextColor={t.soft}
              style={{ fontSize: 15, fontWeight: "700", color: t.fg, backgroundColor: t.surface, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: t.border }}
            />
          </Section>
        )}
        <Section title="混合模式">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {BLEND_ORDER.map((m) => {
              const on = (layer.blendMode ?? "normal") === m;
              return (
                <Pressable key={m} onPress={() => setBlendMode(layer.id, m)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: on ? t.aqua : t.surface, borderWidth: 1, borderColor: on ? t.aqua : t.border }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: on ? "#fff" : t.fg }}>{blendModeLabel[m]}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Section>

        <Section title={`不透明度 ${Math.round((layer.opacity ?? 1) * 100)}%`}>
          <Slider value={layer.opacity ?? 1} onChange={(v) => setOpacity(layer.id, v)} accent={t.aqua} track={t.surfaceMuted} />
        </Section>

        {(isText || isShape) && (
          <Section title="颜色">
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {SWATCHES.map((c) => {
                const on = curColor?.toLowerCase() === c.toLowerCase();
                return (
                  <Pressable key={c} onPress={() => setColor(layer.id, c)} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c, borderWidth: on ? 3 : 1, borderColor: on ? t.aqua : t.border }} />
                );
              })}
            </View>
            <ColorPicker color={curColor ?? "#ffffff"} onChange={(hex) => setColor(layer.id, hex)} />
          </Section>
        )}

        {isText && (
          <Section title="字体">
            <View style={{ flexDirection: "row", gap: 8 }}>
              {FONTS.map((f) => {
                const on = curFont === f.id;
                return (
                  <Pressable key={f.id} onPress={() => setFont(layer.id, f.id)} style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, backgroundColor: on ? t.aqua : t.surface, borderWidth: 1, borderColor: on ? t.aqua : t.border }}>
                    <Text style={{ fontSize: 13, fontWeight: "800", color: on ? "#fff" : t.fg }}>{f.label}</Text>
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
                <Pressable key={e.type} onPress={() => toggleEffect(layer.id, e.type)} style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, backgroundColor: on ? `${t.violet}22` : t.surface, borderWidth: 1.5, borderColor: on ? t.violet : t.border }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: on ? t.violet : t.fg }}>{e.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        {styleEffects.map((e) => (
          <Section key={e.type} title={`${EFFECT_LABEL[e.type]}参数`}>
            {EFFECT_PARAMS[e.type].map((p) => {
              const raw = (e as unknown as Record<string, number>)[p.key] ?? p.min;
              const ratio = (raw - p.min) / (p.max - p.min);
              return (
                <View key={p.key} style={{ gap: 3 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: t.soft }}>{p.label}</Text>
                  <Slider value={ratio} onChange={(v) => setEffectParam(layer.id, e.type, { [p.key]: p.min + v * (p.max - p.min) })} accent={t.violet} track={t.surfaceMuted} />
                </View>
              );
            })}
            <View style={{ flexDirection: "row", gap: 7 }}>
              {SWATCHES.map((c) => {
                const on = e.color.toLowerCase() === c.toLowerCase();
                return <Pressable key={c} onPress={() => setEffectColor(layer.id, e.type, c)} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c, borderWidth: on ? 3 : 1, borderColor: on ? t.violet : t.border }} />;
              })}
            </View>
          </Section>
        ))}

        <Section title="图层运算">
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={() => toggleClip(layer.id)} style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, backgroundColor: layer.clipToBelow ? `${t.water}22` : t.surface, borderWidth: 1.5, borderColor: layer.clipToBelow ? t.waterD : t.border }}>
              <Text style={{ fontSize: 12.5, fontWeight: "800", color: layer.clipToBelow ? t.waterD : t.fg }}>剪贴蒙版</Text>
            </Pressable>
            <Pressable onPress={onMerge} disabled={!hasBelow || Platform.OS !== "web"} style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, opacity: hasBelow && Platform.OS === "web" ? 1 : 0.4 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "800", color: t.fg }}>合并到下层</Text>
            </Pressable>
          </View>
        </Section>

        <Section title={multiSel.length ? `对齐画布（${multiSel.length} 层）` : "对齐画布"}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <MiniBtn label="左" onPress={() => alignToCanvas(alignTargets, "x", "start")} t={t} />
            <MiniBtn label="水平中" onPress={() => alignToCanvas(alignTargets, "x", "center")} t={t} />
            <MiniBtn label="右" onPress={() => alignToCanvas(alignTargets, "x", "end")} t={t} />
            <MiniBtn label="上" onPress={() => alignToCanvas(alignTargets, "y", "start")} t={t} />
            <MiniBtn label="垂直中" onPress={() => alignToCanvas(alignTargets, "y", "center")} t={t} />
            <MiniBtn label="下" onPress={() => alignToCanvas(alignTargets, "y", "end")} t={t} />
          </View>
        </Section>

        <Section title="大小">
          <Slider value={sizeVal} onChange={(v) => setScale(layer.id, sizeMin + v * (sizeMax - sizeMin))} accent={t.aqua} track={t.surfaceMuted} />
        </Section>

        <Section title="变换 / 操作">
          <View style={{ flexDirection: "row", gap: 8 }}>
            <MiniBtn label="缩小" onPress={() => scaleBy(layer.id, 0.9)} t={t} />
            <MiniBtn label="放大" onPress={() => scaleBy(layer.id, 1.1)} t={t} />
            <MiniBtn label="↺15°" onPress={() => rotateBy(layer.id, -Math.PI / 12)} t={t} />
            <MiniBtn label="↻15°" onPress={() => rotateBy(layer.id, Math.PI / 12)} t={t} />
            <MiniBtn label="复制" onPress={() => duplicate(layer.id)} t={t} />
            <MiniBtn label="删除" onPress={() => remove(layer.id)} t={t} danger />
          </View>
        </Section>
      </ScrollView>
    </GlassCard>
  );
}

function MiniBtn({ label, onPress, t, danger }: { label: string; onPress: () => void; t: ReturnType<typeof useTokens>; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
      <Text style={{ fontSize: 12, fontWeight: "800", color: danger ? t.danger : t.fg }}>{label}</Text>
    </Pressable>
  );
}

/** 图层面板（PS 风：显隐 / 锁定 / 排序 / 选中 / 复制删除） */
export function LayerPanel({ onClose }: { onClose: () => void }) {
  const t = useTokens();
  const { doc, selectedId, multiSel, addFill, select, toggleMulti, clearMulti, groupSelected, ungroup, toggleHidden, toggleLocked, moveLayer, duplicate, remove } = useEditor();
  const ordered = [...doc.layers].reverse(); // 顶层在上

  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}>
      <Pressable onPress={onClose} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.25)" }} />
      <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 280, backgroundColor: t.bg, borderLeftWidth: 1, borderLeftColor: t.border, paddingTop: 52 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingBottom: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: "900", color: t.fg }}>图层</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressable onPress={() => addFill("#FF5C90")} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Plus color={t.aqua} size={16} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: t.aqua }}>彩色层</Text>
            </Pressable>
            <Pressable onPress={onClose} hitSlop={10}><X color={t.fg} size={22} /></Pressable>
          </View>
        </View>
        {multiSel.length >= 2 && (
          <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingBottom: 10 }}>
            <Pressable onPress={groupSelected} style={{ flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: t.aqua }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>编组所选 ({multiSel.length})</Text>
            </Pressable>
            <Pressable onPress={clearMulti} style={{ paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: t.border }}>
              <Text style={{ color: t.fg, fontWeight: "800", fontSize: 13 }}>清除</Text>
            </Pressable>
          </View>
        )}
        <ScrollView contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 40, gap: 6 }}>
          {ordered.map((l) => {
            const sel = l.id === selectedId;
            const isBase = l.id === "l-base";
            return (
              <Pressable
                key={l.id}
                onPress={() => {
                  select(l.id);
                  onClose();
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: 12, backgroundColor: sel ? `${t.aqua}1A` : t.surface, borderWidth: 1.5, borderColor: sel ? t.aqua : t.border }}
              >
                {!isBase && (
                  <Pressable
                    onPress={() => toggleMulti(l.id)}
                    hitSlop={6}
                    style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 2, borderColor: multiSel.includes(l.id) ? t.aqua : t.border, backgroundColor: multiSel.includes(l.id) ? t.aqua : "transparent" }}
                  />
                )}
                <Pressable onPress={() => toggleHidden(l.id)} hitSlop={6}>
                  {l.hidden ? <EyeOff color={t.soft} size={18} /> : <Eye color={t.fg} size={18} />}
                </Pressable>
                <Pressable onPress={() => toggleLocked(l.id)} hitSlop={6} disabled={isBase}>
                  {l.locked ? <Lock color={isBase ? t.soft : t.aqua} size={16} /> : <Unlock color={t.soft} size={16} />}
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "800", color: t.fg }}>{l.name ?? layerTypeLabel(l)}</Text>
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: t.soft }}>{layerTypeLabel(l)} · {Math.round((l.opacity ?? 1) * 100)}%</Text>
                </View>
                {!isBase && (
                  <>
                    {l.children?.length ? <Pressable onPress={() => ungroup(l.id)} hitSlop={4}><Ungroup color={t.soft} size={16} /></Pressable> : null}
                    <Pressable onPress={() => moveLayer(l.id, "up")} hitSlop={4}><ChevronUp color={t.soft} size={18} /></Pressable>
                    <Pressable onPress={() => moveLayer(l.id, "down")} hitSlop={4}><ChevronDown color={t.soft} size={18} /></Pressable>
                    <Pressable onPress={() => duplicate(l.id)} hitSlop={4}><Copy color={t.soft} size={16} /></Pressable>
                    <Pressable onPress={() => remove(l.id)} hitSlop={4}><Trash2 color={t.danger} size={16} /></Pressable>
                  </>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
