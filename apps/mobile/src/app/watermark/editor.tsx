import { useEffect, useMemo, useState } from "react";
import { Alert, LayoutChangeEvent, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ChevronLeft, ImagePlus, LayoutGrid, Layers, Redo2, Square, Type, Undo2 } from "lucide-react-native";

import { EmptyState, GlassCard, GradientButton } from "@/components/kit";
import { Inspector, LayerPanel } from "@/components/watermark/panels";
import { fontFamily } from "@/lib/watermark/fonts";
import { pickImage } from "@/lib/watermark/pick-image";
import { bakeClippedLayerToDataURL, downloadDoc } from "@/lib/watermark/render-canvas";
import { useEditor } from "@/store/watermark-editor";
import { useTokens } from "@/theme/tokens";
import { mockWatermarkFlows, solveDoc, type ResolvedContent, type ResolvedEffect, type ResolvedLayer, type ResolvedSize, type WatermarkDoc } from "@lumio/shared";

const BASE_ID = "l-base";

const CANVAS_PRESETS: { label: string; size: { w: number; h: number } | null }[] = [
  { label: "跟随图", size: null },
  { label: "1:1", size: { w: 1400, h: 1400 } },
  { label: "3:4", size: { w: 1050, h: 1400 } },
  { label: "4:3", size: { w: 1400, h: 1050 } },
  { label: "9:16", size: { w: 810, h: 1440 } },
  { label: "16:9", size: { w: 1440, h: 810 } },
];

// Web：禁用图片长按弹出的"保存到手机/分享给好友"系统菜单 + 文本选择（客户反馈会干扰移动水印）
const NO_CALLOUT = Platform.OS === "web" ? ({ userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as Record<string, unknown>) : null;

/** 结算内容 → RN 节点（LayerItem 与 TilePreview 共用） */
function ContentNode({ content, size, effects }: { content: ResolvedContent; size: ResolvedSize; effects?: ResolvedEffect[] }) {
  if (content.kind === "image") {
    const wh = size.mode === "box" ? { width: size.w, height: size.h } : { width: 1, height: 1 };
    return <Image source={{ uri: content.assetRef }} draggable={false} style={[wh, NO_CALLOUT] as object} contentFit="fill" />;
  }
  if (content.kind === "text" && size.mode === "text") {
    // 描边：H5 预览用 CSS text-stroke（RN Text 无原生描边），导出端 canvas strokeText 同步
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

/** 交互图层（文字/图片）：拖拽移动 + 点选。手势结束才提交历史。 */
const CORNERS: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

function LayerItem({
  layer,
  previewShort,
  selected,
  accent,
  locked,
  onSelect,
  onDragEnd,
  onScaleEnd,
  onRotateEnd,
}: {
  layer: ResolvedLayer;
  previewShort: number;
  selected: boolean;
  accent: string;
  locked?: boolean;
  onSelect: (id: string) => void;
  onDragEnd: (id: string, dxNorm: number, dyNorm: number) => void;
  onScaleEnd: (id: string, factor: number) => void;
  onRotateEnd: (id: string, deltaRad: number) => void;
}) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const pScale = useSharedValue(1);
  const pRot = useSharedValue(0);
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);

  const box = layer.size.mode === "box" ? { w: layer.size.w, h: layer.size.h } : measured;
  const left = box ? layer.anchorPx.x - layer.selfAnchor.x * box.w : layer.anchorPx.x;
  const top = box ? layer.anchorPx.y - layer.selfAnchor.y * box.h : layer.anchorPx.y;

  // 单指拖角缩放+旋转（StickerView / PS 自由变换手柄）：以图层中心为锚，按到中心距离比例缩放、按角度差旋转
  const halfW = (box?.w ?? 0) / 2;
  const halfH = (box?.h ?? 0) / 2;
  const cosr = Math.cos(layer.rotation);
  const sinr = Math.sin(layer.rotation);
  const ivx = halfW * cosr - halfH * sinr; // 中心→右下角向量（含旋转），屏幕坐标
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

  // 双指缩放/旋转（PS 自由变换的触摸版）：gesture-handler 直接给出累计 scale/rotation，结束时一次性提交（保证撤销粒度）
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
    transform: [
      { translateX: left + tx.value },
      { translateY: top + ty.value },
      { rotate: `${layer.rotation + pRot.value}rad` },
      { scale: pScale.value },
    ],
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
          selected ? { borderWidth: 1.5, borderColor: accent, borderStyle: "dashed", borderRadius: 4 } : null,
          aStyle,
        ]}
      >
        <ContentNode content={layer.content} size={layer.size} effects={layer.effects} />
        {selected && box
          ? CORNERS.map(([cx, cy], i) => (
              <View
                key={i}
                pointerEvents="none"
                style={{ position: "absolute", left: cx * box.w - 5, top: cy * box.h - 5, width: 10, height: 10, borderRadius: 3, backgroundColor: "#fff", borderWidth: 1.5, borderColor: accent }}
              />
            ))
          : null}
        {selected && box && !locked ? (
          <GestureDetector gesture={handlePan}>
            <View style={{ position: "absolute", left: box.w - 14, top: box.h - 14, width: 28, height: 28, borderRadius: 14, backgroundColor: accent, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 13, fontWeight: "900" }}>⤡</Text>
            </View>
          </GestureDetector>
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

/** 剪贴蒙版预览（Web 精确）：把「被下层 alpha 裁剪后」的本层烘焙成透明图铺在画布上，非交互 */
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

function ToolButton({ icon, label, onPress, disabled, accent }: { icon: React.ReactNode; label: string; onPress: () => void; disabled?: boolean; accent?: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={{ alignItems: "center", gap: 4, opacity: disabled ? 0.35 : 1, minWidth: 56 }}>
      <View style={{ height: 40, width: 40, alignItems: "center", justifyContent: "center", borderRadius: 14 }}>{icon}</View>
      <Text style={{ fontSize: 11, fontWeight: "800", color: accent }}>{label}</Text>
    </Pressable>
  );
}

export default function WatermarkEditorScreen() {
  const t = useTokens();
  const router = useRouter();
  const { doc, source, selectedId, past, future, canvasSize, setSource, setCanvasSize, loadDoc, addText, addImage, addTile, addShape, nudge, scaleBy, rotateBy, select, setMulti, clearMulti, undo, redo } = useEditor();

  const [canvasBox, setCanvasBox] = useState({ w: 0, h: 0 });
  const [showLayers, setShowLayers] = useState(false);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null);
  // 画布缩放/平移（客户反馈：无法放大画布看细节）
  const zoom = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const baseZoom = useSharedValue(1);
  const basePanX = useSharedValue(0);
  const basePanY = useSharedValue(0);

  // 画布宽高比：自定义画布尺寸优先，否则跟随目标图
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

  // 框选（客户反馈：多个水印同图时选取部分）：单指在空白拖出矩形 → 命中锚点的图层进多选
  const endMarquee = () => {
    setMarquee((m) => {
      if (m && resolved) {
        const x1 = Math.min(m.x0, m.x);
        const y1 = Math.min(m.y0, m.y);
        const x2 = Math.max(m.x0, m.x);
        const y2 = Math.max(m.y0, m.y);
        if (x2 - x1 < 6 && y2 - y1 < 6) {
          select(null);
          clearMulti();
        } else {
          const ids = resolved.layers.filter((l) => l.id !== BASE_ID && l.anchorPx.x >= x1 && l.anchorPx.x <= x2 && l.anchorPx.y >= y1 && l.anchorPx.y <= y2).map((l) => l.id);
          if (ids.length) setMulti(ids);
          else {
            select(null);
            clearMulti();
          }
        }
      }
      return null;
    });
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
  // useAnimatedStyle 会"冻结"其读取的 shared value；须在所有写入(手势回调)之后声明，否则 react-compiler 报错
  const stageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: panX.value }, { translateY: panY.value }, { scale: zoom.value }] }));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* 顶部栏 */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 10, gap: 12 }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <ChevronLeft color={t.fg} size={24} strokeWidth={2.4} />
            <Text style={{ color: t.fg, fontSize: 16, fontWeight: "900" }}>水印编辑器</Text>
          </Pressable>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressable onPress={undo} disabled={!past.length} hitSlop={8} style={{ opacity: past.length ? 1 : 0.3 }}>
              <Undo2 color={t.fg} size={22} strokeWidth={2.3} />
            </Pressable>
            <Pressable onPress={redo} disabled={!future.length} hitSlop={8} style={{ opacity: future.length ? 1 : 0.3 }}>
              <Redo2 color={t.fg} size={22} strokeWidth={2.3} />
            </Pressable>
            <GradientButton label="导出" onPress={onExport} height={38} style={{ paddingHorizontal: 18 }} />
          </View>
        </View>

        {/* 画布尺寸预设（客户反馈：可设定画布大小，保证底图/水印尺寸一致） */}
        <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 14, paddingBottom: 8, flexWrap: "wrap" }}>
          {CANVAS_PRESETS.map((p) => {
            const on = p.size ? !!canvasSize && Math.abs(p.size.w / p.size.h - canvasSize.w / canvasSize.h) < 0.01 : !canvasSize;
            return (
              <Pressable key={p.label} onPress={() => setCanvasSize(p.size)} style={{ paddingHorizontal: 11, paddingVertical: 5, borderRadius: 10, backgroundColor: on ? t.aqua : t.surface, borderWidth: 1, borderColor: on ? t.aqua : t.border }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: on ? "#fff" : t.soft }}>{p.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* 画布 */}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }} onLayout={(e) => setCanvasBox({ w: e.nativeEvent.layout.width - 32, h: e.nativeEvent.layout.height - 32 })}>
          {!source && doc.layers.length === 0 ? (
            <GlassCard style={{ padding: 8 }}>
              <EmptyState title="从一张目标图开始" sub="上传你的作品，加水印图层，导出高清成品" />
              <View style={{ padding: 12, gap: 8 }}>
                <GradientButton label="＋ 选择目标图" onPress={onPickBase} />
                <Pressable onPress={() => loadDoc(mockWatermarkFlows[0].doc)} style={{ alignItems: "center", paddingVertical: 8 }}>
                  <Text style={{ color: t.soft, fontSize: 13, fontWeight: "700" }}>或载入示例流程</Text>
                </Pressable>
              </View>
            </GlassCard>
          ) : (
            <View style={{ width: preview.w, height: preview.h, borderRadius: 8, overflow: "hidden", backgroundColor: t.surfaceMuted }}>
              <Animated.View style={[{ width: preview.w, height: preview.h }, stageStyle]}>
              {source ? <Image source={{ uri: source.uri }} draggable={false} style={[{ position: "absolute", left: 0, top: 0, width: preview.w, height: preview.h }, NO_CALLOUT] as object} contentFit="fill" /> : null}
              {/* 空白区手势：单指框选 / 双指平移 / 捏合缩放（在图层之下、底图之上） */}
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
                    accent={t.aqua}
                    locked={doc.layers.find((d) => d.id === l.id)?.locked}
                    onSelect={select}
                    onDragEnd={nudge}
                    onScaleEnd={scaleBy}
                    onRotateEnd={rotateBy}
                  />
                );
              })}
              {marquee ? (
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", left: Math.min(marquee.x0, marquee.x), top: Math.min(marquee.y0, marquee.y), width: Math.abs(marquee.x - marquee.x0), height: Math.abs(marquee.y - marquee.y0), borderWidth: 1.5, borderColor: t.aqua, borderStyle: "dashed", backgroundColor: `${t.aqua}18` }}
                />
              ) : null}
              </Animated.View>
            </View>
          )}
        </View>

        {/* 选中层属性检查器（PS 风） */}
        {selected ? <Inspector layer={selected} /> : null}

        {/* 底部工具条 */}
        <GlassCard style={{ marginHorizontal: 12, marginBottom: 12, paddingVertical: 10, paddingHorizontal: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-around" }}>
            <ToolButton icon={<ImagePlus color={t.aqua} size={22} />} label={source ? "换图" : "目标图"} onPress={onPickBase} accent={t.fg} />
            <ToolButton icon={<Type color={t.violet} size={22} />} label="文字" onPress={() => addText()} accent={t.fg} />
            <ToolButton icon={<ImagePlus color={t.violet} size={22} />} label="图片" onPress={onAddImage} accent={t.fg} />
            <ToolButton icon={<LayoutGrid color={t.water} size={22} />} label="平铺" onPress={() => addTile()} accent={t.fg} />
            <ToolButton icon={<Square color={t.water} size={22} />} label="形状" onPress={() => addShape("rect")} accent={t.fg} />
            <ToolButton icon={<Layers color={t.fg} size={22} />} label="图层" onPress={() => setShowLayers(true)} accent={t.fg} />
          </View>
        </GlassCard>
      </SafeAreaView>

      {showLayers ? <LayerPanel onClose={() => setShowLayers(false)} /> : null}
    </View>
  );
}
