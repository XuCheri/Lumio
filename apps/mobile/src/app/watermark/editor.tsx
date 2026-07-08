import { useEffect, useMemo, useState } from "react";
import { Alert, LayoutChangeEvent, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Copy, Crop, ImagePlus, Layers, LayoutGrid, Paintbrush, Palette, Redo2, SlidersHorizontal, Square, Trash2, Type, Undo2, X } from "lucide-react-native";

import { CanvasSheet, ColorSheet, Inspector, LayerPanel, Slider, textOf } from "@/components/watermark/panels";
import { PaintSurface } from "@/components/watermark/paint-surface";
import { E } from "@/components/watermark/theme";
import { fontFamily } from "@/lib/watermark/fonts";
import { pickImage } from "@/lib/watermark/pick-image";
import { bakeClippedLayerToDataURL, downloadDoc } from "@/lib/watermark/render-canvas";
import { useEditor } from "@/store/watermark-editor";
import { mockWatermarkFlows, solveDoc, type ResolvedContent, type ResolvedEffect, type ResolvedLayer, type ResolvedSize, type WatermarkDoc } from "@lumio/shared";

const BASE_ID = "l-base";

// Web：禁用图片长按弹出的"保存/分享"系统菜单 + 文本选择（客户反馈会干扰移动水印）
const NO_CALLOUT = Platform.OS === "web" ? ({ userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as Record<string, unknown>) : null;
const CORNERS: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

/** 结算内容 → RN 节点（LayerItem 与 TilePreview 共用） */
function ContentNode({ content, size, effects }: { content: ResolvedContent; size: ResolvedSize; effects?: ResolvedEffect[] }) {
  if (content.kind === "image") {
    const wh = size.mode === "box" ? { width: size.w, height: size.h } : { width: 1, height: 1 };
    return <Image source={{ uri: content.assetRef }} draggable={false} style={[wh, NO_CALLOUT] as object} contentFit="fill" />;
  }
  if (content.kind === "text" && size.mode === "text") {
    const stroke = effects?.find((e): e is Extract<ResolvedEffect, { type: "stroke" }> => e.type === "stroke");
    const strokeStyle =
      stroke && Platform.OS === "web"
        ? ({ WebkitTextStrokeWidth: `${stroke.widthPx}px`, WebkitTextStrokeColor: stroke.color, paintOrder: "stroke" } as Record<string, unknown>)
        : null;
    return (
      <Text style={[{ fontSize: size.fontSizePx, color: content.color, fontWeight: "600", letterSpacing: size.letterSpacingPx, fontFamily: fontFamily(content.fontId) }, NO_CALLOUT, strokeStyle] as object}>
        {content.lines.join("\n")}
      </Text>
    );
  }
  if (content.kind === "shape" && size.mode === "box") {
    const radius = content.shape === "circle" ? Math.min(size.w, size.h) / 2 : 6;
    return <View style={{ width: size.w, height: size.h, backgroundColor: content.fill ?? "transparent", borderRadius: radius, borderColor: content.stroke, borderWidth: content.stroke ? 2 : 0 }} />;
  }
  return null;
}

/** 交互图层：拖拽移动 + 双指/单指拖角缩放旋转 + 贴纸式选框（×删除 / ⤢缩放旋转） */
function LayerItem({
  layer,
  previewShort,
  selected,
  locked,
  onSelect,
  onDragEnd,
  onScaleEnd,
  onRotateEnd,
  onDelete,
}: {
  layer: ResolvedLayer;
  previewShort: number;
  selected: boolean;
  locked?: boolean;
  onSelect: (id: string) => void;
  onDragEnd: (id: string, dxNorm: number, dyNorm: number) => void;
  onScaleEnd: (id: string, factor: number) => void;
  onRotateEnd: (id: string, deltaRad: number) => void;
  onDelete: (id: string) => void;
}) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const pScale = useSharedValue(1);
  const pRot = useSharedValue(0);
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);

  const box = layer.size.mode === "box" ? { w: layer.size.w, h: layer.size.h } : measured;
  const left = box ? layer.anchorPx.x - layer.selfAnchor.x * box.w : layer.anchorPx.x;
  const top = box ? layer.anchorPx.y - layer.selfAnchor.y * box.h : layer.anchorPx.y;

  const halfW = (box?.w ?? 0) / 2;
  const halfH = (box?.h ?? 0) / 2;
  const cosr = Math.cos(layer.rotation);
  const sinr = Math.sin(layer.rotation);
  const ivx = halfW * cosr - halfH * sinr;
  const ivy = halfW * sinr + halfH * cosr;
  const ivLen = Math.max(1, Math.hypot(ivx, ivy));
  const handlePan = Gesture.Pan()
    .onUpdate((e) => {
      if (locked) return;
      const nvx = ivx + e.translationX;
      const nvy = ivy + e.translationY;
      pScale.value = Math.max(0.15, Math.hypot(nvx, nvy) / ivLen);
      pRot.value = Math.atan2(nvy, nvx) - Math.atan2(ivy, ivx);
    })
    .onEnd(() => {
      if (locked) return;
      runOnJS(onScaleEnd)(layer.id, pScale.value);
      runOnJS(onRotateEnd)(layer.id, pRot.value);
      pScale.value = 1;
      pRot.value = 0;
    });
  const delTap = Gesture.Tap().onEnd(() => runOnJS(onDelete)(layer.id));

  const pan = Gesture.Pan()
    .requireExternalGestureToFail(handlePan)
    .onBegin(() => {
      runOnJS(onSelect)(layer.id);
    })
    .onUpdate((e) => {
      if (locked) return;
      tx.value = e.translationX;
      ty.value = e.translationY;
    })
    .onEnd(() => {
      if (locked) return;
      runOnJS(onDragEnd)(layer.id, tx.value / previewShort, ty.value / previewShort);
      tx.value = 0;
      ty.value = 0;
    });
  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      if (!locked) pScale.value = e.scale;
    })
    .onEnd(() => {
      if (locked) return;
      runOnJS(onScaleEnd)(layer.id, pScale.value);
      pScale.value = 1;
    });
  const rotation = Gesture.Rotation()
    .onUpdate((e) => {
      if (!locked) pRot.value = e.rotation;
    })
    .onEnd(() => {
      if (locked) return;
      runOnJS(onRotateEnd)(layer.id, pRot.value);
      pRot.value = 0;
    });
  const composed = Gesture.Simultaneous(pan, pinch, rotation);

  const aStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: left + tx.value }, { translateY: top + ty.value }, { rotate: `${layer.rotation + pRot.value}rad` }, { scale: pScale.value }],
    opacity: box ? layer.opacity : 0,
  }));
  const sizeStyle = layer.size.mode === "box" ? { width: box?.w, height: box?.h } : undefined;

  return (
    <GestureDetector gesture={composed}>
      <Animated.View
        onLayout={(e: LayoutChangeEvent) => {
          if (layer.size.mode !== "box") setMeasured({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
        }}
        style={[
          { position: "absolute", left: 0, top: 0, mixBlendMode: layer.blendMode },
          sizeStyle,
          selected ? { borderWidth: 1.5, borderColor: E.accent, borderStyle: "dashed", borderRadius: 4 } : null,
          aStyle,
        ]}
      >
        <ContentNode content={layer.content} size={layer.size} effects={layer.effects} />
        {selected && box
          ? CORNERS.map(([cx, cy], i) => (
              <View key={i} pointerEvents="none" style={{ position: "absolute", left: cx * box.w - 4, top: cy * box.h - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: "#fff", borderWidth: 1.5, borderColor: E.accent }} />
            ))
          : null}
        {selected && box && !locked ? (
          <>
            <GestureDetector gesture={delTap}>
              <View style={{ position: "absolute", left: -13, top: -13, width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
                <X color="#17131f" size={15} strokeWidth={3} />
              </View>
            </GestureDetector>
            <GestureDetector gesture={handlePan}>
              <View style={{ position: "absolute", left: box.w - 13, top: box.h - 13, width: 26, height: 26, borderRadius: 13, backgroundColor: E.accent, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#fff", fontSize: 13, fontWeight: "900" }}>⤡</Text>
              </View>
            </GestureDetector>
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/** 平铺水印预览（近似；导出以 canvas 为准）。非交互。 */
function TilePreview({ layer, W, H }: { layer: ResolvedLayer; W: number; H: number }) {
  if (layer.content.kind !== "tile") return null;
  const { unit, unitSize, angle, gapPx, stagger } = layer.content;
  const box =
    unitSize.mode === "box"
      ? { w: unitSize.w, h: unitSize.h }
      : { w: Math.max(unitSize.fontSizePx, unitSize.fontSizePx * (unit.kind === "text" ? unit.lines[0]?.length ?? 1 : 1) * 0.6), h: unitSize.fontSizePx * 1.25 };
  const stepX = box.w + gapPx.x;
  const stepY = box.h + gapPx.y;
  const diag = Math.hypot(W, H);
  const items: { x: number; y: number; key: string }[] = [];
  if (stepX > 4 && stepY > 4) {
    let row = 0;
    for (let y = -diag; y <= diag && items.length < 120; y += stepY, row++) {
      const offX = stagger && row % 2 !== 0 ? stepX / 2 : 0;
      for (let x = -diag + offX; x <= diag && items.length < 120; x += stepX) items.push({ x, y, key: `${x.toFixed(0)}-${y.toFixed(0)}` });
    }
  }
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, overflow: "hidden", opacity: layer.opacity, mixBlendMode: layer.blendMode }}>
      <View style={{ position: "absolute", left: W / 2, top: H / 2, transform: [{ rotate: `${angle}rad` }] }}>
        {items.map((it) => (
          <View key={it.key} style={{ position: "absolute", left: it.x - box.w / 2, top: it.y - box.h / 2 }}>
            <ContentNode content={unit} size={unitSize} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** 剪贴蒙版预览（Web 精确）：烘焙「被下层 alpha 裁剪后」的本层铺回画布，非交互 */
function ClipLayer({ doc, belowId, layer, W, H }: { doc: WatermarkDoc; belowId: string; layer: ResolvedLayer; W: number; H: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    bakeClippedLayerToDataURL(doc, belowId, layer.id, { width: W, height: H })
      .then((u) => alive && setUrl(u || null))
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [doc, belowId, layer.id, W, H]);
  if (!url) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, opacity: layer.opacity, mixBlendMode: layer.blendMode }}>
      <Image source={{ uri: url }} draggable={false} style={[{ width: "100%", height: "100%" }, NO_CALLOUT] as object} contentFit="fill" />
    </View>
  );
}

function CtxBtn({ icon, label, onPress, danger }: { icon: React.ReactNode; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ alignItems: "center", gap: 4, minWidth: 52 }}>
      {icon}
      <Text style={{ fontSize: 11, fontWeight: "800", color: danger ? E.danger : E.text }}>{label}</Text>
    </Pressable>
  );
}

function RailBtn({ icon: Icon, label, onPress }: { icon: typeof Type; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ alignItems: "center", gap: 5, minWidth: 46 }}>
      <Icon color={E.text} size={22} strokeWidth={2} />
      <Text style={{ fontSize: 11, fontWeight: "700", color: E.muted }}>{label}</Text>
    </Pressable>
  );
}

type Sheet = null | "style" | "color" | "canvas" | "layers";

export default function WatermarkEditorScreen() {
  const router = useRouter();
  const { doc, source, selectedId, past, future, canvasSize, setSource, loadDoc, addText, addImage, addTile, addShape, addRasterLayer, updateRaster, nudge, scaleBy, setScale, setOpacity, setText, rotateBy, duplicate, remove, select, setMulti, clearMulti, undo, redo } = useEditor();

  const [canvasBox, setCanvasBox] = useState({ w: 0, h: 0 });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [painting, setPainting] = useState<{ layerId?: string; seedUrl?: string } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null);
  const zoom = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const baseZoom = useSharedValue(1);
  const basePanX = useSharedValue(0);
  const basePanY = useSharedValue(0);

  const aspect = canvasSize ? canvasSize.w / canvasSize.h : source ? source.width / source.height : 0.75;
  const preview = useMemo(() => {
    const availW = canvasBox.w;
    const availH = canvasBox.h;
    if (availW <= 0 || availH <= 0) return { w: 0, h: 0 };
    let w = availW;
    let h = w / aspect;
    if (h > availH) {
      h = availH;
      w = h * aspect;
    }
    return { w, h };
  }, [canvasBox, aspect]);

  const resolved = useMemo(() => (preview.w > 0 ? solveDoc(doc, {}, { width: preview.w, height: preview.h }) : null), [doc, preview]);
  const previewShort = Math.min(preview.w, preview.h) || 1;
  const selected = doc.layers.find((l) => l.id === selectedId && l.id !== BASE_ID) ?? null;

  // 绘制层作图分辨率（长边 1200，按画布宽高比）
  const paintLong = 1200;
  const paintW = aspect >= 1 ? paintLong : Math.round(paintLong * aspect);
  const paintH = aspect >= 1 ? Math.round(paintLong / aspect) : paintLong;

  const selText = selected ? textOf(selected) : null;
  const isTextSel = !!selText;
  const isShapeSel = selected?.content?.kind === "shape";
  const sizeMin = selText ? 0.01 : 0.05;
  const sizeMax = selText ? 0.4 : 2;
  const curSize = selText ? selText.fontSizeRatio : selected?.transform.sizeRatio ?? 0.2;
  const sizeVal = Math.max(0, Math.min(1, (curSize - sizeMin) / (sizeMax - sizeMin)));

  async function onPickBase() {
    const img = await pickImage();
    if (img) setSource(img);
    else if (Platform.OS !== "web") Alert.alert("选图", "MVP 暂仅 H5 支持选图，原生端稍后接入。");
  }
  async function onAddImage() {
    const img = await pickImage();
    if (img) addImage(img);
    else if (Platform.OS !== "web") Alert.alert("加图片", "MVP 暂仅 H5 支持，原生端稍后接入。");
  }
  async function onExport() {
    if (Platform.OS !== "web") {
      Alert.alert("导出", "MVP 高清导出仅 H5；原生端走服务端渲染（见方案三期）。");
      return;
    }
    if (!source) {
      Alert.alert("导出", "请先选择一张目标图。");
      return;
    }
    const exportSize = canvasSize ? { width: canvasSize.w, height: canvasSize.h } : { width: source.width, height: source.height };
    try {
      await downloadDoc(doc, {}, exportSize, "lumio-watermark.png");
    } catch (e) {
      Alert.alert("导出失败", e instanceof Error ? e.message : String(e));
    }
  }

  // 注意：store 动作（select/setMulti/clearMulti）必须在 setState 更新函数之外调用，
  // 否则会在渲染阶段触发别组件更新，报 "Cannot update a component while rendering"。
  const onPaint = () => {
    if (Platform.OS !== "web") {
      Alert.alert("画笔", "画笔功能目前仅 H5 支持，原生端稍后接入。");
      return;
    }
    if (selected && selected.content?.kind === "raster") setPainting({ layerId: selected.id, seedUrl: selected.content.assetRef });
    else setPainting({});
  };

  const endMarquee = () => {
    const m = marquee;
    setMarquee(null);
    if (!m || !resolved) return;
    const x1 = Math.min(m.x0, m.x);
    const y1 = Math.min(m.y0, m.y);
    const x2 = Math.max(m.x0, m.x);
    const y2 = Math.max(m.y0, m.y);
    if (x2 - x1 < 6 && y2 - y1 < 6) {
      select(null);
      clearMulti();
      return;
    }
    const ids = resolved.layers.filter((l) => l.id !== BASE_ID && l.anchorPx.x >= x1 && l.anchorPx.x <= x2 && l.anchorPx.y >= y1 && l.anchorPx.y <= y2).map((l) => l.id);
    if (ids.length) setMulti(ids);
    else {
      select(null);
      clearMulti();
    }
  };
  const pinchG = Gesture.Pinch()
    .onBegin(() => {
      "worklet";
      baseZoom.value = zoom.value;
    })
    .onUpdate((e) => {
      zoom.value = Math.max(1, Math.min(5, baseZoom.value * e.scale));
    })
    .onEnd(() => {
      "worklet";
      if (zoom.value <= 1.02) {
        zoom.value = 1;
        panX.value = 0;
        panY.value = 0;
      }
    });
  const panG = Gesture.Pan()
    .minPointers(2)
    .onBegin(() => {
      "worklet";
      basePanX.value = panX.value;
      basePanY.value = panY.value;
    })
    .onUpdate((e) => {
      const maxX = ((zoom.value - 1) * preview.w) / 2;
      const maxY = ((zoom.value - 1) * preview.h) / 2;
      panX.value = Math.max(-maxX, Math.min(maxX, basePanX.value + e.translationX));
      panY.value = Math.max(-maxY, Math.min(maxY, basePanY.value + e.translationY));
    });
  const marqueeG = Gesture.Pan()
    .maxPointers(1)
    .onBegin((e) => runOnJS(setMarquee)({ x0: e.x, y0: e.y, x: e.x, y: e.y }))
    .onUpdate((e) => runOnJS(setMarquee)((m) => (m ? { ...m, x: e.x, y: e.y } : null)))
    .onEnd(() => runOnJS(endMarquee)());
  const canvasGesture = Gesture.Simultaneous(pinchG, panG, marqueeG);
  const stageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: panX.value }, { translateY: panY.value }, { scale: zoom.value }] }));

  const empty = !source && doc.layers.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: E.screen }}>
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: E.chrome }}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <X color={E.text} size={24} strokeWidth={2.4} />
          </Pressable>
          <View style={{ flexDirection: "row", gap: 20 }}>
            <Pressable onPress={undo} disabled={!past.length} hitSlop={8} style={{ opacity: past.length ? 1 : 0.3 }}>
              <Undo2 color={E.text} size={22} strokeWidth={2.3} />
            </Pressable>
            <Pressable onPress={redo} disabled={!future.length} hitSlop={8} style={{ opacity: future.length ? 1 : 0.3 }}>
              <Redo2 color={E.text} size={22} strokeWidth={2.3} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Pressable onPress={() => setSheet("layers")} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Layers color={E.text} size={21} strokeWidth={2.2} />
              <Text style={{ color: E.text, fontSize: 13, fontWeight: "800" }}>图层</Text>
            </Pressable>
            <Pressable onPress={onExport} style={{ backgroundColor: E.accent, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 8 }}>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>保存</Text>
            </Pressable>
          </View>
        </View>

        <View style={{ flex: 1, backgroundColor: E.canvas, alignItems: "center", justifyContent: "center", padding: 16 }} onLayout={(e) => setCanvasBox({ w: e.nativeEvent.layout.width - 32, h: e.nativeEvent.layout.height - 32 })}>
          {empty ? (
            <View style={{ alignItems: "center", gap: 14, padding: 20 }}>
              <ImagePlus color={E.muted} size={46} strokeWidth={1.6} />
              <Text style={{ color: E.text, fontSize: 15, fontWeight: "800" }}>从一张目标图开始</Text>
              <Text style={{ color: E.muted, fontSize: 12.5, fontWeight: "600" }}>上传作品 · 加水印 · 导出高清</Text>
              <Pressable onPress={onPickBase} style={{ backgroundColor: E.accent, borderRadius: 18, paddingHorizontal: 26, paddingVertical: 12, marginTop: 4 }}>
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>＋ 选择目标图</Text>
              </Pressable>
              <Pressable onPress={() => loadDoc(mockWatermarkFlows[0].doc)} hitSlop={8}>
                <Text style={{ color: E.muted, fontSize: 13, fontWeight: "700" }}>或载入示例流程</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={{ width: preview.w, height: preview.h, borderRadius: 8, overflow: "hidden", backgroundColor: "#000" }}>
                <Animated.View style={[{ width: preview.w, height: preview.h }, stageStyle]}>
                  {source ? <Image source={{ uri: source.uri }} draggable={false} style={[{ position: "absolute", left: 0, top: 0, width: preview.w, height: preview.h }, NO_CALLOUT] as object} contentFit="fill" /> : null}
                  <GestureDetector gesture={canvasGesture}>
                    <View style={{ position: "absolute", left: 0, top: 0, width: preview.w, height: preview.h }} />
                  </GestureDetector>
                  {resolved?.layers.map((l, i) => {
                    if (l.id === BASE_ID) return null;
                    if (l.content.kind === "tile") return <TilePreview key={l.id} layer={l} W={preview.w} H={preview.h} />;
                    if (l.clipToBelow && Platform.OS === "web" && i > 0) {
                      return <ClipLayer key={l.id} doc={doc} belowId={resolved.layers[i - 1].id} layer={l} W={preview.w} H={preview.h} />;
                    }
                    return (
                      <LayerItem
                        key={l.id}
                        layer={l}
                        previewShort={previewShort}
                        selected={l.id === selectedId}
                        locked={doc.layers.find((d) => d.id === l.id)?.locked}
                        onSelect={select}
                        onDragEnd={nudge}
                        onScaleEnd={scaleBy}
                        onRotateEnd={rotateBy}
                        onDelete={remove}
                      />
                    );
                  })}
                  {marquee ? (
                    <View pointerEvents="none" style={{ position: "absolute", left: Math.min(marquee.x0, marquee.x), top: Math.min(marquee.y0, marquee.y), width: Math.abs(marquee.x - marquee.x0), height: Math.abs(marquee.y - marquee.y0), borderWidth: 1.5, borderColor: E.accent, borderStyle: "dashed", backgroundColor: `${E.accent}22` }} />
                  ) : null}
                </Animated.View>
              </View>
              <Pressable onPress={() => setSheet("canvas")} style={{ position: "absolute", right: 20, bottom: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: E.chrome, borderWidth: 1, borderColor: E.border, alignItems: "center", justifyContent: "center" }}>
                <Crop color={E.text} size={19} />
              </Pressable>
            </>
          )}
        </View>

        {selected && !sheet ? (
          <View style={{ backgroundColor: E.chrome, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, gap: 10, borderTopWidth: 1, borderTopColor: E.border }}>
            {isTextSel ? (
              <TextInput value={selText?.text ?? ""} onChangeText={(v) => setText(selected.id, v)} placeholder="输入文字" placeholderTextColor={E.muted} style={{ color: E.text, backgroundColor: E.chip, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, fontWeight: "700", borderWidth: 1, borderColor: E.border }} />
            ) : null}
            <View style={{ flexDirection: "row", justifyContent: "space-around", alignItems: "center" }}>
              <CtxBtn icon={<SlidersHorizontal color={E.text} size={21} />} label="样式" onPress={() => setSheet("style")} />
              {isTextSel || isShapeSel ? <CtxBtn icon={<Palette color={E.text} size={21} />} label="颜色" onPress={() => setSheet("color")} /> : null}
              <CtxBtn icon={<Copy color={E.text} size={20} />} label="复制" onPress={() => duplicate(selected.id)} />
              <CtxBtn icon={<Trash2 color={E.danger} size={20} />} label="删除" danger onPress={() => remove(selected.id)} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Text style={{ color: E.muted, fontSize: 12, fontWeight: "700", width: 30 }}>大小</Text>
              <View style={{ flex: 1 }}>
                <Slider value={sizeVal} onChange={(v) => setScale(selected.id, sizeMin + v * (sizeMax - sizeMin))} />
              </View>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Text style={{ color: E.muted, fontSize: 12, fontWeight: "700", width: 30 }}>透明</Text>
              <View style={{ flex: 1 }}>
                <Slider value={selected.opacity ?? 1} onChange={(v) => setOpacity(selected.id, v)} />
              </View>
            </View>
          </View>
        ) : null}

        <View style={{ backgroundColor: E.chrome, borderTopWidth: 1, borderTopColor: E.border }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 12, gap: 24, alignItems: "center" }}>
            <RailBtn icon={Type} label="文字" onPress={() => addText()} />
            <RailBtn icon={ImagePlus} label="图片" onPress={onAddImage} />
            <RailBtn icon={LayoutGrid} label="平铺" onPress={() => addTile()} />
            <RailBtn icon={Square} label="形状" onPress={() => addShape("rect")} />
            <RailBtn icon={Paintbrush} label="画笔" onPress={onPaint} />
            <RailBtn icon={Crop} label="画布" onPress={() => setSheet("canvas")} />
          </ScrollView>
        </View>
      </SafeAreaView>

      {sheet === "style" && selected ? <Inspector layer={selected} onClose={() => setSheet(null)} /> : null}
      {sheet === "color" && selected ? <ColorSheet layer={selected} onClose={() => setSheet(null)} /> : null}
      {sheet === "canvas" ? <CanvasSheet onPickBase={onPickBase} onClose={() => setSheet(null)} /> : null}
      {sheet === "layers" ? <LayerPanel onClose={() => setSheet(null)} /> : null}

      {painting ? (
        <PaintSurface
          seedUrl={painting.seedUrl ?? null}
          baseUrl={source?.uri ?? null}
          width={paintW}
          height={paintH}
          boxW={preview.w}
          boxH={preview.h}
          onDone={(url) => {
            if (url) {
              if (painting.layerId) updateRaster(painting.layerId, url);
              else addRasterLayer(url, paintW, paintH);
            }
            setPainting(null);
          }}
          onCancel={() => setPainting(null)}
        />
      ) : null}
    </View>
  );
}
