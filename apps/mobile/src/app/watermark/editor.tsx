import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAccountRedirect } from "@/hooks/use-account-redirect";
import {
  BookmarkPlus,
  Copy,
  Crop,
  ImagePlus,
  Layers,
  LayoutGrid,
  Paintbrush,
  Palette,
  Redo2,
  SlidersHorizontal,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react-native";

import {
  CanvasSheet,
  ColorSheet,
  Inspector,
  LayerPanel,
  SheetShell,
  Slider,
  textOf,
} from "@/components/watermark/panels";
import { SaveImageSheet } from "@/components/watermark/save-sheet";
import { PaintSurface } from "@/components/watermark/paint-surface";
import RenderCanvas from "@/components/watermark/render-surface";
import { saveRenderedDataUrl } from "@/lib/watermark/image-file";
import { E } from "@/components/watermark/theme";
import { authClient, USE_REAL_API } from "@/lib/http";
import { useSession } from "@/store/session";
import { queryClient } from "@/lib/query";
import {
  assertWatermarkSession,
  cloudDraftApi,
  cloudDraftKey,
  loadCloudDraft,
  prepareCloudSave,
  watermarkRequestId,
  type DraftSaveAttempt,
} from "@/lib/watermark/cloud-drafts";
import { fontFamily } from "@/lib/watermark/fonts";
import { useImageSelection } from "@/lib/watermark/use-image-selection";
import { readSelectionImage } from "@/lib/watermark/selection-context";
import { isWeChat, notify } from "@/lib/watermark/notify";
import {
  bakeClippedLayerToDataURL,
  exportDocToBlob,
  capTargetSize,
} from "@/lib/watermark/render-canvas";
import { useKeyboardInset } from "@/lib/watermark/use-keyboard-inset";
import {
  findLayer,
  useEditor,
  useEditorAccount,
} from "@/store/watermark-editor";
import { useWatermarkFlows } from "@/store/watermark-flows";
import { FlowInputs } from "@/components/watermark/flow-inputs";
import { softCardEdge } from "@/theme/tokens";
import {
  compileFlow,
  flowInputChoices,
  FlowInputSettings,
  type FlowInputSetting,
  mockWatermarkFlows,
  schema,
  solveDoc,
  paintUsesBase,
  type ResolvedContent,
  type ResolvedDoc,
  type ResolvedEffect,
  type ResolvedLayer,
  type ResolvedSize,
  type WatermarkDoc,
  type WatermarkDraftView,
  type WatermarkRecipe,
  type WatermarkSlot,
  type WatermarkPaintContent,
} from "@lumio/shared";

const BASE_ID = "l-base";

// Web：禁用图片长按弹出的"保存/分享"系统菜单 + 文本选择（客户反馈会干扰移动水印）
const NO_CALLOUT =
  Platform.OS === "web"
    ? ({
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
      } as Record<string, unknown>)
    : null;
const CORNERS: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

/** 结算内容 → RN 节点（LayerItem 与 TilePreview 共用） */
function PaintContentNode({
  content,
  size,
  effects,
}: {
  content: Extract<ResolvedContent, { kind: "paint" }>;
  size: Extract<ResolvedSize, { mode: "box" }>;
  effects?: ResolvedEffect[];
}) {
  const resolved = useMemo<ResolvedDoc>(
    () => ({
      width: size.w,
      height: size.h,
      layers: [
        {
          id: "paint-preview",
          opacity: 1,
          blendMode: "normal",
          clipToBelow: false,
          covers: true,
          rotation: 0,
          anchorPx: { x: 0, y: 0 },
          selfAnchor: { x: 0, y: 0 },
          size,
          content,
          effects: effects ?? [],
        },
      ],
    }),
    [content, size, effects],
  );
  return (
    <View pointerEvents="none" style={{ width: size.w, height: size.h }}>
      <RenderCanvas
        doc={resolved}
        dom={{
          scrollEnabled: false,
          style: {
            width: size.w,
            height: size.h,
            backgroundColor: "transparent",
          },
        }}
      />
    </View>
  );
}

function ContentNode({
  content,
  size,
  effects,
}: {
  content: ResolvedContent;
  size: ResolvedSize;
  effects?: ResolvedEffect[];
}) {
  if (content.kind === "paint" && size.mode === "box")
    return <PaintContentNode content={content} size={size} effects={effects} />;
  if (content.kind === "image") {
    const wh =
      size.mode === "box"
        ? { width: size.w, height: size.h }
        : { width: 1, height: 1 };
    // cover：与导出端一致（导出用源裁剪 drawImage），底图/绘制层不拉伸变形
    return (
      <Image
        source={{ uri: content.assetRef }}
        draggable={false}
        style={[wh, NO_CALLOUT] as object}
        contentFit="cover"
      />
    );
  }
  if (content.kind === "text" && size.mode === "text") {
    const stroke = effects?.find(
      (e): e is Extract<ResolvedEffect, { type: "stroke" }> =>
        e.type === "stroke",
    );
    const strokeStyle =
      stroke && Platform.OS === "web"
        ? ({
            WebkitTextStrokeWidth: `${stroke.widthPx}px`,
            WebkitTextStrokeColor: stroke.color,
            paintOrder: "stroke",
          } as Record<string, unknown>)
        : null;
    // 投影/外发光预览可见（审查 bug：之前只有导出才出现）。RN Text 单阴影：dropShadow 优先，其次 outerGlow
    const shadow = effects?.find(
      (e): e is Extract<ResolvedEffect, { type: "dropShadow" }> =>
        e.type === "dropShadow",
    );
    const glow = effects?.find(
      (e): e is Extract<ResolvedEffect, { type: "outerGlow" }> =>
        e.type === "outerGlow",
    );
    const shadowStyle = shadow
      ? {
          textShadowColor: shadow.color,
          textShadowOffset: { width: shadow.dxPx, height: shadow.dyPx },
          textShadowRadius: shadow.blurPx,
        }
      : glow
        ? {
            textShadowColor: glow.color,
            textShadowOffset: { width: 0, height: 0 },
            textShadowRadius: glow.blurPx,
          }
        : null;
    return (
      <Text
        style={
          [
            // lineHeight 1.25 与导出端 canvas 行高常数一致（审查：预览用浏览器默认 ~1.15 导致多行错位）
            {
              fontSize: size.fontSizePx,
              lineHeight: size.fontSizePx * 1.25,
              color: content.color,
              fontWeight: "600",
              letterSpacing: size.letterSpacingPx,
              fontFamily: fontFamily(content.fontId),
            },
            shadowStyle,
            NO_CALLOUT,
            strokeStyle,
          ] as object
        }
      >
        {content.lines.join("\n")}
      </Text>
    );
  }
  if (content.kind === "shape" && size.mode === "box") {
    // 与导出对齐：矩形直角（导出无圆角）、描边 2px（导出 lineWidth=2）
    const radius =
      content.shape === "circle" ? Math.min(size.w, size.h) / 2 : 0;
    const isLine = content.shape === "line" || content.shape === "arrow";
    return (
      <View
        style={{
          width: size.w,
          height: size.h,
          backgroundColor: isLine
            ? (content.stroke ?? content.fill ?? "transparent")
            : (content.fill ?? "transparent"),
          borderRadius: radius,
          borderColor: content.stroke,
          borderWidth: !isLine && content.stroke ? 2 : 0,
        }}
      />
    );
  }
  return null;
}

/** 交互图层：拖拽移动 + 双指/单指拖角缩放旋转 + 贴纸式选框（×删除 / ⤢缩放旋转） */
function LayerItem({
  layer,
  previewShort,
  selected,
  locked,
  zoom,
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
  /** 画布缩放：RNGH web 的 translation/坐标是屏幕像素，需除以 zoom 还原 stage 本地坐标 */
  zoom: SharedValue<number>;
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
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(
    null,
  );

  const box =
    layer.size.mode === "box" ? { w: layer.size.w, h: layer.size.h } : measured;
  const left = box
    ? layer.anchorPx.x - layer.selfAnchor.x * box.w
    : layer.anchorPx.x;
  const top = box
    ? layer.anchorPx.y - layer.selfAnchor.y * box.h
    : layer.anchorPx.y;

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
      const z = zoom.value || 1;
      const nvx = ivx + e.translationX / z;
      const nvy = ivy + e.translationY / z;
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
      const z = zoom.value || 1;
      tx.value = e.translationX / z;
      ty.value = e.translationY / z;
    })
    .onEnd(() => {
      if (locked) return;
      runOnJS(onDragEnd)(
        layer.id,
        tx.value / previewShort,
        ty.value / previewShort,
      );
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
    transform: [
      { translateX: left + tx.value },
      { translateY: top + ty.value },
      { rotate: `${layer.rotation + pRot.value}rad` },
      { scale: pScale.value },
    ],
    opacity: box ? layer.opacity : 0,
  }));
  const sizeStyle =
    layer.size.mode === "box" ? { width: box?.w, height: box?.h } : undefined;

  return (
    <GestureDetector gesture={composed}>
      <Animated.View
        onLayout={(e: LayoutChangeEvent) => {
          if (layer.size.mode !== "box")
            setMeasured({
              w: e.nativeEvent.layout.width,
              h: e.nativeEvent.layout.height,
            });
        }}
        style={[
          {
            position: "absolute",
            left: 0,
            top: 0,
            mixBlendMode: layer.blendMode,
          },
          sizeStyle,
          selected
            ? {
                borderWidth: 1.5,
                borderColor: E.accent,
                borderStyle: "dashed",
                borderRadius: 4,
              }
            : null,
          aStyle,
        ]}
      >
        <ContentNode
          content={layer.content}
          size={layer.size}
          effects={layer.effects}
        />
        {selected && box
          ? CORNERS.map(([cx, cy], i) => (
              <View
                key={i}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: cx * box.w - 4,
                  top: cy * box.h - 4,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: "#fff",
                  borderWidth: 1.5,
                  borderColor: E.accent,
                }}
              />
            ))
          : null}
        {selected && box && !locked ? (
          <>
            <GestureDetector gesture={delTap}>
              <View
                style={{
                  position: "absolute",
                  left: -13,
                  top: -13,
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: "#fff",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X color="#17131f" size={15} strokeWidth={3} />
              </View>
            </GestureDetector>
            <GestureDetector gesture={handlePan}>
              <View
                style={{
                  position: "absolute",
                  left: box.w - 13,
                  top: box.h - 13,
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: E.accent,
                  borderWidth: 2,
                  borderColor: "#fff",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{ color: "#fff", fontSize: 13, fontWeight: "900" }}
                >
                  ⤡
                </Text>
              </View>
            </GestureDetector>
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/** 平铺水印预览（近似；导出以 canvas 为准）。非交互。 */
function TilePreview({
  layer,
  W,
  H,
}: {
  layer: ResolvedLayer;
  W: number;
  H: number;
}) {
  if (layer.content.kind !== "tile") return null;
  const { unit, unitSize, angle, gapPx, stagger } = layer.content;
  // 估宽：CJK≈1em、ASCII≈0.6em（审查：之前统一 0.6em 使中文平铺密度预览≠导出）
  const estWidth = (s: string) =>
    Array.from(s).reduce(
      (acc, ch) => acc + ((ch.codePointAt(0) ?? 0) > 0xff ? 1 : 0.6),
      0,
    );
  const box =
    unitSize.mode === "box"
      ? { w: unitSize.w, h: unitSize.h }
      : {
          w: Math.max(
            unitSize.fontSizePx,
            unitSize.fontSizePx *
              (unit.kind === "text" ? estWidth(unit.lines[0] ?? "") : 1),
          ),
          h: unitSize.fontSizePx * 1.25,
        };
  const stepX = box.w + gapPx.x;
  const stepY = box.h + gapPx.y;
  const diag = Math.hypot(W, H);
  const items: { x: number; y: number; key: string }[] = [];
  if (stepX > 4 && stepY > 4) {
    let row = 0;
    for (let y = -diag; y <= diag && items.length < 120; y += stepY, row++) {
      const offX = stagger && row % 2 !== 0 ? stepX / 2 : 0;
      for (let x = -diag + offX; x <= diag && items.length < 120; x += stepX)
        items.push({ x, y, key: `${x.toFixed(0)}-${y.toFixed(0)}` });
    }
  }
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: H,
        overflow: "hidden",
        opacity: layer.opacity,
        mixBlendMode: layer.blendMode,
      }}
    >
      <View
        style={{
          position: "absolute",
          left: W / 2,
          top: H / 2,
          transform: [{ rotate: `${angle}rad` }],
        }}
      >
        {items.map((it) => (
          <View
            key={it.key}
            style={{
              position: "absolute",
              left: it.x - box.w / 2,
              top: it.y - box.h / 2,
            }}
          >
            <ContentNode content={unit} size={unitSize} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** 剪贴蒙版预览（Web 精确）：烘焙「被下层 alpha 裁剪后」的本层铺回画布，非交互 */
function ClipLayer({
  doc,
  belowId,
  layer,
  W,
  H,
}: {
  doc: WatermarkDoc;
  belowId: string;
  layer: ResolvedLayer;
  W: number;
  H: number;
}) {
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
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: H,
        opacity: layer.opacity,
        mixBlendMode: layer.blendMode,
      }}
    >
      <Image
        source={{ uri: url }}
        draggable={false}
        style={[{ width: "100%", height: "100%" }, NO_CALLOUT] as object}
        contentFit="fill"
      />
    </View>
  );
}

/** 铺满画布的层（画笔绘制层/彩色层/合并层）：solve 忽略其 offset/sizeRatio，拖动无意义；
 *  必须非交互渲染，否则会盖住整个画布拦截所有手势（审查 high bug）。选中/调属性走图层面板。 */
function CoverLayer({
  layer,
  W,
  H,
  selected,
}: {
  layer: ResolvedLayer;
  W: number;
  H: number;
  selected: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: H,
        opacity: layer.opacity,
        mixBlendMode: layer.blendMode,
        borderWidth: selected ? 1.5 : 0,
        borderColor: E.accent,
        borderStyle: "dashed",
      }}
    >
      <ContentNode
        content={layer.content}
        size={layer.size}
        effects={layer.effects}
      />
    </View>
  );
}

function CtxBtn({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{ alignItems: "center", gap: 4, minWidth: 52 }}
    >
      {icon}
      <Text
        style={{
          fontSize: 11,
          fontWeight: "800",
          color: danger ? E.danger : E.text,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function RailBtn({
  icon: Icon,
  label,
  onPress,
}: {
  icon: typeof Type;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ alignItems: "center", gap: 5, minWidth: 46 }}
    >
      <Icon color={E.text} size={22} strokeWidth={2} />
      <Text style={{ fontSize: 11, fontWeight: "700", color: E.muted }}>
        {label}
      </Text>
    </Pressable>
  );
}

type Sheet = null | "style" | "color" | "canvas" | "layers";

export default function WatermarkEditorScreen() {
  const accountId = useSession((s) => s.user?.id ?? "guest");
  const { fresh } = useLocalSearchParams<{ fresh?: string }>();
  return <WatermarkEditorBody key={`${accountId}:${fresh ?? "draft"}`} />;
}
function WatermarkEditorBody() {
  const router = useRouter();
  const {
    doc,
    source,
    selectedId,
    past,
    future,
    canvasSize,
    loadDoc,
    addText,
    addTile,
    addShape,
    savePaint,
    nudge,
    scaleBy,
    setScale,
    setOpacity,
    setText,
    rotateBy,
    duplicate,
    remove,
    select,
    setMulti,
    clearMulti,
    undo,
    redo,
  } = useEditor();

  const [canvasBox, setCanvasBox] = useState({ w: 0, h: 0 });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [painting, setPainting] = useState<{
    layerId?: string;
    content: WatermarkPaintContent;
    epoch: number;
  } | null>(null);
  const exporting = useRef(false);
  const exportClaim = useRef<string | null>(null);
  const [nativeExport, setNativeExport] = useState<{
    id: string;
    epoch: number;
    resolved: ResolvedDoc;
  } | null>(null);
  const [showSaveFlow, setShowSaveFlow] = useState(false);
  const [saveUrl, setSaveUrl] = useState<string | null>(null);
  const kbInset = useKeyboardInset();
  const [flowName, setFlowName] = useState("");
  const { saveFlow } = useWatermarkFlows();

  const session = useSession();
  const userId = session.user?.id;
  const editorAccount = useEditorAccount();
  const [cloudDraft, setCloudDraft] = useState<WatermarkDraftView | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudMessage, setCloudMessage] = useState("");
  const [cloudSaving, setCloudSaving] = useState(false);
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!nativeExport) return;
    const timer = setTimeout(() => {
      if (exportClaim.current === nativeExport.id) return;
      exporting.current = false;
      setNativeExport(null);
      if (mounted.current && authClient.getEpoch() === nativeExport.epoch)
        notify("导出超时", "图片未能完成绘制，请重试或减小画布尺寸");
    }, 60000);
    return () => clearTimeout(timer);
  }, [nativeExport]);
  const loadedKey = useRef("");
  const [selectionReadyKey, setSelectionReadyKey] = useState("");
  const newDraftId = useRef(watermarkRequestId());
  const sourceToRef = useRef(new Map<string, string>());
  const uploadIds = useRef(new Map<string, string>());
  const saveAttempt = useRef<DraftSaveAttempt | null>(null);
  const authoredSlots = useRef<WatermarkSlot[]>([]);
  const [inputSettings, setInputSettings] = useState<FlowInputSetting[]>([]);
  const inputChoices = flowInputChoices(doc, [], false, BASE_ID).map(
    (choice) => ({
      ...choice,
      ...inputSettings.find((setting) => setting.layerId === choice.layerId),
    }),
  );
  const restoreInputSettings = (
    savedDoc: WatermarkDoc,
    slots: WatermarkSlot[],
  ) =>
    setInputSettings(
      flowInputChoices(savedDoc, slots, true, BASE_ID).map(
        ({ layerId, enabled, label, required }) => ({
          layerId,
          enabled,
          label,
          required,
        }),
      ),
    );
  const params = useLocalSearchParams<{
    flowId?: string;
    draftId?: string;
    kind?: string;
    fresh?: string;
  }>();
  const returnParams = (["draftId", "fresh", "kind"] as const)
    .filter((key) => params[key])
    .map((key) => `${key}=${encodeURIComponent(params[key]!)}`)
    .join("&");
  const selectionContext = (paint?: {
    content: WatermarkPaintContent;
    layerId?: string;
  }) => {
    const state = useEditor.getState();
    return {
      state: {
        doc: state.doc,
        source: state.source,
        selectedId: state.selectedId,
        canvasSize: state.canvasSize,
        past: state.past,
        future: state.future,
      },
      cloudDraft,
      flowName,
      newDraftId: newDraftId.current,
      sourceToRef: [...sourceToRef.current],
      authoredSlots: authoredSlots.current,
      inputSettings,
      paint,
    };
  };
  const selectImage = useImageSelection({
    route: `/watermark/editor${returnParams ? `?${returnParams}` : ""}`,
    ready:
      !USE_REAL_API ||
      (editorAccount.ready &&
        !cloudLoading &&
        selectionReadyKey ===
          `${userId}:${params.draftId ?? params.fresh ?? "new"}` &&
        (!params.draftId || cloudDraft?.id === params.draftId)),
    apply(result) {
      const saved = result.context as ReturnType<typeof selectionContext>;
      if (
        !saved ||
        !schema.WatermarkDoc.safeParse(saved.state?.doc).success ||
        !Array.isArray(saved.state.past) ||
        !Array.isArray(saved.state.future) ||
        ![...saved.state.past, ...saved.state.future].every(
          (d) => schema.WatermarkDoc.safeParse(d).success,
        ) ||
        !Array.isArray(saved.sourceToRef) ||
        !Array.isArray(saved.authoredSlots)
      )
        throw new Error("Invalid editor selection context");
      const source = readSelectionImage(saved.state.source);
      const size = saved.state.canvasSize;
      if (
        size &&
        (!Number.isFinite(size.w) ||
          !Number.isFinite(size.h) ||
          size.w < 1 ||
          size.h < 1 ||
          size.w > 12000 ||
          size.h > 12000)
      )
        throw new Error("Invalid canvas size");
      useEditor.setState({
        doc: saved.state.doc,
        source,
        selectedId: saved.state.selectedId,
        canvasSize: size,
        past: saved.state.past,
        future: saved.state.future,
      });
      sourceToRef.current = new Map(saved.sourceToRef);
      authoredSlots.current = saved.authoredSlots;
      setInputSettings(FlowInputSettings.parse(saved.inputSettings ?? []));
      newDraftId.current = saved.newDraftId;
      setCloudDraft(saved.cloudDraft);
      setFlowName(saved.flowName);
      if (!result.image) return;
      if (result.target === "image")
        useEditor.getState().addImage(result.image);
      else {
        useEditor.getState().setSource(result.image);
        if (result.target === "paint" && saved.paint)
          setPainting({ ...saved.paint, epoch: authClient.getEpoch() });
      }
    },
  });
  useAccountRedirect(
    `/watermark/editor${returnParams ? `?${returnParams}` : ""}`,
    USE_REAL_API,
  );
  useEffect(() => {
    if (!USE_REAL_API) {
      const f =
        useWatermarkFlows
          .getState()
          .myFlows.find((x) => x.id === params.flowId) ??
        mockWatermarkFlows.find((x) => x.id === params.flowId);
      if (f) {
        let alive = true;
        void Promise.resolve().then(() => {
          if (!alive) return;
          loadDoc(f.doc);
          authoredSlots.current = f.slots;
          restoreInputSettings(f.doc, f.slots);
        });
        return () => {
          alive = false;
        };
      } else if (
        params.kind === "text" &&
        !useEditor.getState().doc.layers.some((l) => l.id !== BASE_ID)
      )
        addText();
      return;
    }
    if (!session.ready) return;
    if (!session.isAuthed || !userId) return;
    if (!editorAccount.ready || editorAccount.userId !== userId) return;
    const key = `${userId}:${params.draftId ?? params.fresh ?? "new"}`;
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    sourceToRef.current = new Map();
    uploadIds.current = new Map();
    saveAttempt.current = null;
    authoredSlots.current = [];
    newDraftId.current = watermarkRequestId();
    if (!params.draftId) {
      if (params.fresh) useEditor.getState().reset();
      if (
        params.kind === "text" &&
        !useEditor.getState().doc.layers.some((l) => l.id !== BASE_ID)
      )
        addText();
      // Let the external editor reset propagate before a recovered selection is applied.
      void Promise.resolve().then(() => {
        if (mounted.current && loadedKey.current === key) {
          setInputSettings([]);
          setSelectionReadyKey(key);
        }
      });
      return;
    }
    let alive = true;
    loadCloudDraft(params.draftId)
      .then((result) => {
        if (!alive) return;
        useEditor.getState().reset();
        loadDoc(result.recipe.doc);
        useEditor.getState().setCanvasSize(result.recipe.canvasSize);
        sourceToRef.current = result.sourceToRef;
        authoredSlots.current = result.recipe.slots;
        restoreInputSettings(result.recipe.doc, result.recipe.slots);
        setCloudDraft(result.draft);
        setFlowName(result.draft.title);
        setSelectionReadyKey(key);
      })
      .catch((error) => {
        if (alive)
          setCloudMessage(
            error instanceof Error ? error.message : "云端流程读取失败",
          );
      })
      .finally(() => {
        if (alive) setCloudLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    params.draftId,
    params.flowId,
    params.fresh,
    params.kind,
    session.ready,
    session.isAuthed,
    userId,
    editorAccount.ready,
    editorAccount.userId,
    loadDoc,
    addText,
    router,
  ]);
  // 框选走 shared values（审查 perf：之前每个 pointermove setState 整树重渲）
  const mqOn = useSharedValue(0);
  const mqX0 = useSharedValue(0);
  const mqY0 = useSharedValue(0);
  const mqX1 = useSharedValue(0);
  const mqY1 = useSharedValue(0);
  const zoom = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const baseZoom = useSharedValue(1);
  const basePanX = useSharedValue(0);
  const basePanY = useSharedValue(0);

  const aspect = canvasSize
    ? canvasSize.w / canvasSize.h
    : source
      ? source.width / source.height
      : 0.75;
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

  const resolved = useMemo(
    () =>
      preview.w > 0
        ? solveDoc(doc, {}, { width: preview.w, height: preview.h })
        : null,
    [doc, preview],
  );
  const previewShort = Math.min(preview.w, preview.h) || 1;
  // 递归查找：编组子层也能选中（审查 bug：只查顶层导致子层无属性条）
  const selected =
    selectedId && selectedId !== BASE_ID
      ? findLayer(doc.layers, selectedId)
      : null;

  // 绘制层作图分辨率（长边 1200，按画布宽高比）
  const paintLong = 1200;
  const paintW = Math.max(
    1,
    aspect >= 1 ? paintLong : Math.round(paintLong * aspect),
  );
  const paintH = Math.max(
    1,
    aspect >= 1 ? Math.round(paintLong / aspect) : paintLong,
  );

  const selText = selected ? textOf(selected) : null;
  const isTextSel = !!selText;
  const isShapeSel = selected?.content?.kind === "shape";
  const sizeMin = selText ? 0.01 : 0.05;
  const sizeMax = selText ? 0.4 : 2;
  const curSize = selText
    ? selText.fontSizeRatio
    : (selected?.transform.sizeRatio ?? 0.2);
  const sizeVal = Math.max(
    0,
    Math.min(1, (curSize - sizeMin) / (sizeMax - sizeMin)),
  );

  async function onPickBase() {
    const epoch = authClient.getEpoch();
    try {
      await selectImage("base", selectionContext());
    } catch (error) {
      if (mounted.current && authClient.getEpoch() === epoch)
        notify(
          "选图失败",
          error instanceof Error ? error.message : "请重新选择图片",
        );
    }
  }
  async function onAddImage() {
    const epoch = authClient.getEpoch();
    try {
      await selectImage("image", selectionContext(), 1024);
    } catch (error) {
      if (mounted.current && authClient.getEpoch() === epoch)
        notify(
          "选图失败",
          error instanceof Error ? error.message : "请重新选择图片",
        );
    }
  }
  async function onExport() {
    if (exporting.current) return;
    if (!source) {
      notify("导出", "请先选择一张目标图。");
      return;
    }
    const exportSize = canvasSize
      ? { width: canvasSize.w, height: canvasSize.h }
      : { width: source.width, height: source.height };
    const epoch = authClient.getEpoch();
    exporting.current = true;
    if (Platform.OS !== "web") {
      try {
        const size = capTargetSize(exportSize.width, exportSize.height);
        setNativeExport({
          id: watermarkRequestId(),
          epoch,
          resolved: solveDoc(doc, {}, size),
        });
      } catch (e) {
        exporting.current = false;
        notify("导出失败", e instanceof Error ? e.message : "无法创建画布");
      }
      return;
    }
    try {
      const { blob } = await exportDocToBlob(doc, {}, exportSize);
      if (!mounted.current || authClient.getEpoch() !== epoch) return;
      const url = URL.createObjectURL(blob);
      if (isWeChat()) {
        setSaveUrl(url); // 微信屏蔽 a[download]：改为长按图片保存
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = "lumio-watermark.png";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      if (mounted.current && authClient.getEpoch() === epoch)
        notify("导出失败", e instanceof Error ? e.message : String(e));
    } finally {
      exporting.current = false;
    }
  }

  // 注意：store 动作（select/setMulti/clearMulti）必须在 setState 更新函数之外调用，
  // 否则会在渲染阶段触发别组件更新，报 "Cannot update a component while rendering"。
  // 存为流程：doc 固化为声明式配方（目标图→base 槽位、文字→可替换槽位），落「我的流程」
  async function onSaveFlow() {
    if (saving.current) return;
    const hasLayers = doc.layers.some((l) => l.id !== BASE_ID);
    if (!hasLayers) {
      setCloudMessage("先加至少一个水印图层再存流程。");
      return;
    }
    const title = flowName.trim() || "我的水印流程";
    const id = USE_REAL_API
      ? (cloudDraft?.id ?? newDraftId.current)
      : `flow-${Date.now().toString(36)}`;
    const epoch = authClient.getEpoch();
    if (
      USE_REAL_API &&
      (!session.isAuthed ||
        !editorAccount.ready ||
        cloudLoading ||
        (params.draftId && cloudDraft?.id !== params.draftId))
    )
      return;
    saving.current = true;
    setCloudSaving(true);
    setCloudMessage("");
    try {
      const compiled = compileFlow(doc, {
        id,
        title,
        sellerId: session.user?.id ?? "u-self",
        sellerName: session.user?.nickname ?? "我",
        coverUrl: "",
        baseLayerId: BASE_ID,
        slots: authoredSlots.current,
        inputs: inputChoices.map(({ layerId, enabled, label, required }) => ({
          layerId,
          enabled,
          label,
          required,
        })),
      });
      if (USE_REAL_API) {
        const recipe: WatermarkRecipe = {
          editorVersion: compiled.editorVersion,
          doc: compiled.doc,
          slots: compiled.slots,
          standardTestSizes: compiled.standardTestSizes,
          canvasSize,
        };
        const attempt = await prepareCloudSave({
          recipe,
          title,
          revision: cloudDraft?.revision ?? 0,
          epoch,
          sourceToRef: sourceToRef.current,
          uploadIds: uploadIds.current,
          previous: saveAttempt.current,
        });
        saveAttempt.current = attempt;
        assertWatermarkSession(epoch);
        const result = await cloudDraftApi.save(id, attempt.input);
        assertWatermarkSession(epoch);
        if (!mounted.current) return;
        setCloudDraft(result);
        setFlowName(result.title);
        saveAttempt.current = null;
        authoredSlots.current = compiled.slots;
        loadedKey.current = `${session.user!.id}:${result.id}`;
        router.setParams({ draftId: result.id });
        void queryClient.invalidateQueries({
          queryKey: cloudDraftKey(session.user!.id),
        });
        setCloudMessage(`已保存到云端 · 第 ${result.revision} 版`);
      } else {
        saveFlow(compiled);
        setCloudMessage("已保存到本设备");
      }
      setShowSaveFlow(false);
    } catch (error) {
      if (mounted.current && authClient.getEpoch() === epoch)
        setCloudMessage(
          error instanceof Error ? error.message : "保存失败，请重试",
        );
    } finally {
      saving.current = false;
      if (mounted.current) setCloudSaving(false);
    }
  }

  const onPaint = async () => {
    const epoch = authClient.getEpoch();
    if (
      selected?.locked &&
      ["paint", "raster"].includes(selected.content?.kind ?? "")
    ) {
      notify("画笔", "请先解锁绘制图层。");
      return;
    }
    const current = selected?.content;
    const content: WatermarkPaintContent =
      current?.kind === "paint"
        ? current
        : {
            kind: "paint",
            version: 1,
            baseLayerId: BASE_ID,
            authoredWidth: paintW,
            authoredHeight: paintH,
            operations: [],
            ...(current?.kind === "raster"
              ? { seedAssetRef: current.assetRef }
              : {}),
          };
    if (!source && paintUsesBase(content.operations)) {
      try {
        await selectImage(
          "paint",
          selectionContext({
            content,
            ...(["paint", "raster"].includes(current?.kind ?? "")
              ? { layerId: selected!.id }
              : {}),
          }),
        );
      } catch (e) {
        if (mounted.current && authClient.getEpoch() === epoch)
          notify("选图失败", e instanceof Error ? e.message : "请重新选择图片");
        return;
      }
      return;
    }
    setPainting({
      content,
      epoch,
      ...(["paint", "raster"].includes(current?.kind ?? "")
        ? { layerId: selected!.id }
        : {}),
    });
  };

  const endMarqueeWith = (ax: number, ay: number, bx: number, by: number) => {
    if (!resolved) return;
    const x1 = Math.min(ax, bx);
    const y1 = Math.min(ay, by);
    const x2 = Math.max(ax, bx);
    const y2 = Math.max(ay, by);
    if (x2 - x1 < 6 && y2 - y1 < 6) return; // 过小视为误动，交给 tap 处理取消选中
    const ids = resolved.layers
      .filter(
        (l) =>
          !l.covers &&
          l.id !== BASE_ID &&
          l.anchorPx.x >= x1 &&
          l.anchorPx.x <= x2 &&
          l.anchorPx.y >= y1 &&
          l.anchorPx.y <= y2,
      )
      .map((l) => l.id);
    if (ids.length) setMulti(ids);
    else {
      select(null);
      clearMulti();
    }
  };
  const deselect = () => {
    select(null);
    clearMulti();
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
      panX.value = Math.max(
        -maxX,
        Math.min(maxX, basePanX.value + e.translationX),
      );
      panY.value = Math.max(
        -maxY,
        Math.min(maxY, basePanY.value + e.translationY),
      );
    });
  // 框选：坐标除以 zoom 还原 stage 本地坐标（RNGH web 给的是屏幕像素，审查 high bug）；
  // 全程 shared values 驱动，不触发 React 重渲（审查 perf）
  const marqueeG = Gesture.Pan()
    .maxPointers(1)
    .minDistance(8)
    .onBegin((e) => {
      "worklet";
      const z = zoom.value || 1;
      mqX0.value = e.x / z;
      mqY0.value = e.y / z;
      mqX1.value = mqX0.value;
      mqY1.value = mqY0.value;
    })
    .onStart(() => {
      "worklet";
      mqOn.value = 1;
    })
    .onUpdate((e) => {
      "worklet";
      const z = zoom.value || 1;
      mqX1.value = e.x / z;
      mqY1.value = e.y / z;
    })
    .onEnd((_e, success) => {
      mqOn.value = 0;
      if (success)
        runOnJS(endMarqueeWith)(mqX0.value, mqY0.value, mqX1.value, mqY1.value);
    });
  // 轻点空白取消选中（Pan 未达 minDistance 不回调 onEnd，必须单独用 Tap）
  const tapG = Gesture.Tap()
    .maxDuration(300)
    .onEnd((_e, success) => {
      if (success) runOnJS(deselect)();
    });
  const canvasGesture = Gesture.Simultaneous(
    pinchG,
    panG,
    Gesture.Exclusive(marqueeG, tapG),
  );
  // useAnimatedStyle 须声明在所有 shared value 写入之后（react-compiler 约束）
  const stageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: panX.value },
      { translateY: panY.value },
      { scale: zoom.value },
    ],
  }));
  const marqueeStyle = useAnimatedStyle(() => ({
    opacity: mqOn.value,
    left: Math.min(mqX0.value, mqX1.value),
    top: Math.min(mqY0.value, mqY1.value),
    width: Math.abs(mqX1.value - mqX0.value),
    height: Math.abs(mqY1.value - mqY0.value),
  }));

  const empty = !source && doc.layers.length === 0;

  if (
    USE_REAL_API &&
    (!session.ready ||
      !session.isAuthed ||
      !editorAccount.ready ||
      cloudLoading ||
      (params.draftId && cloudDraft?.id !== params.draftId))
  ) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: E.screen,
          padding: 24,
          justifyContent: "center",
          gap: 16,
        }}
      >
        <Text style={{ color: E.text }}>
          {cloudMessage || "正在读取你的流程…"}
        </Text>
        {cloudMessage ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/watermark")}
          >
            <Text style={{ color: E.accent }}>返回水印坊重新打开</Text>
          </Pressable>
        ) : null}
      </SafeAreaView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: E.screen }}>
      <StatusBar style="light" />
      <SafeAreaView
        edges={["top", "bottom"]}
        accessibilityElementsHidden={Boolean(painting)}
        importantForAccessibility={painting ? "no-hide-descendants" : "auto"}
        pointerEvents={painting ? "none" : "auto"}
        style={{ flex: 1, paddingBottom: kbInset }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 22,
            paddingVertical: 12,
            backgroundColor: E.chrome,
          }}
        >
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <X color={E.text} size={24} strokeWidth={2.4} />
          </Pressable>
          <View style={{ flexDirection: "row", gap: 20 }}>
            <Pressable
              onPress={undo}
              disabled={!past.length}
              hitSlop={8}
              style={{ opacity: past.length ? 1 : 0.3 }}
            >
              <Undo2 color={E.text} size={22} strokeWidth={2.3} />
            </Pressable>
            <Pressable
              onPress={redo}
              disabled={!future.length}
              hitSlop={8}
              style={{ opacity: future.length ? 1 : 0.3 }}
            >
              <Redo2 color={E.text} size={22} strokeWidth={2.3} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressable
              onPress={() => setSheet("layers")}
              hitSlop={8}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Layers color={E.text} size={21} strokeWidth={2.2} />
              <Text style={{ color: E.text, fontSize: 13, fontWeight: "800" }}>
                图层
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setCloudMessage("");
                setShowSaveFlow(true);
              }}
              disabled={cloudSaving}
              hitSlop={8}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <BookmarkPlus color={E.text} size={21} strokeWidth={2.2} />
              <Text style={{ color: E.text, fontSize: 13, fontWeight: "800" }}>
                存流程
              </Text>
            </Pressable>
            <Pressable
              onPress={onExport}
              accessibilityRole="button"
              accessibilityLabel="导出图片"
              accessibilityState={{ busy: Boolean(nativeExport) }}
              style={{
                backgroundColor: E.accent,
                borderRadius: 10,
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.58)",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>
                导出
              </Text>
            </Pressable>
          </View>
        </View>

        <View
          style={{
            flex: 1,
            backgroundColor: E.canvas,
            alignItems: "center",
            justifyContent: "center",
            padding: 22,
          }}
          onLayout={(e) =>
            setCanvasBox({
              w: e.nativeEvent.layout.width - 44,
              h: e.nativeEvent.layout.height - 44,
            })
          }
        >
          {empty ? (
            <View style={{ alignItems: "center", gap: 14, padding: 20 }}>
              <ImagePlus color={E.muted} size={46} strokeWidth={1.6} />
              <Text style={{ color: E.text, fontSize: 15, fontWeight: "800" }}>
                从一张目标图开始
              </Text>
              <Text
                style={{ color: E.muted, fontSize: 12.5, fontWeight: "600" }}
              >
                上传作品 · 加水印 · 导出高清
              </Text>
              <Pressable
                onPress={onPickBase}
                style={{
                  backgroundColor: E.accent,
                  borderRadius: 12,
                  paddingHorizontal: 26,
                  paddingVertical: 12,
                  marginTop: 4,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.58)",
                }}
              >
                <Text
                  style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}
                >
                  ＋ 选择目标图
                </Text>
              </Pressable>
              <Pressable
                onPress={() => loadDoc(mockWatermarkFlows[0].doc)}
                hitSlop={8}
              >
                <Text
                  style={{ color: E.muted, fontSize: 13, fontWeight: "700" }}
                >
                  或载入示例流程
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View
                style={{
                  width: preview.w,
                  height: preview.h,
                  overflow: "hidden",
                  backgroundColor: "#000",
                  ...softCardEdge(6),
                }}
              >
                <Animated.View
                  style={[{ width: preview.w, height: preview.h }, stageStyle]}
                >
                  {/* 底图从 resolved doc 渲染（而非 source 状态）：撤销换图/隐藏底图时预览与导出一致；cover 不变形 */}
                  {(() => {
                    const base = resolved?.layers.find((l) => l.id === BASE_ID);
                    return base && base.content.kind === "image" ? (
                      <Image
                        source={{ uri: base.content.assetRef }}
                        accessibilityLabel={
                          source
                            ? `目标图 ${source.width}×${source.height} 像素`
                            : undefined
                        }
                        draggable={false}
                        style={
                          [
                            {
                              position: "absolute",
                              left: 0,
                              top: 0,
                              width: preview.w,
                              height: preview.h,
                              opacity: base.opacity,
                            },
                            NO_CALLOUT,
                          ] as object
                        }
                        contentFit="cover"
                      />
                    ) : null;
                  })()}
                  <GestureDetector gesture={canvasGesture}>
                    <View
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        width: preview.w,
                        height: preview.h,
                      }}
                    />
                  </GestureDetector>
                  {resolved?.layers.map((l, i) => {
                    if (l.id === BASE_ID) return null;
                    if (l.content.kind === "tile")
                      return (
                        <TilePreview
                          key={l.id}
                          layer={l}
                          W={preview.w}
                          H={preview.h}
                        />
                      );
                    if (l.clipToBelow && Platform.OS === "web" && i > 0) {
                      return (
                        <ClipLayer
                          key={l.id}
                          doc={doc}
                          belowId={resolved.layers[i - 1].id}
                          layer={l}
                          W={preview.w}
                          H={preview.h}
                        />
                      );
                    }
                    // 铺满画布的层（绘制层/彩色层/合并层）非交互渲染，否则拦截整个画布手势
                    if (l.covers)
                      return (
                        <CoverLayer
                          key={l.id}
                          layer={l}
                          W={preview.w}
                          H={preview.h}
                          selected={l.id === selectedId}
                        />
                      );
                    return (
                      <LayerItem
                        key={l.id}
                        layer={l}
                        previewShort={previewShort}
                        selected={l.id === selectedId}
                        locked={findLayer(doc.layers, l.id)?.locked}
                        zoom={zoom}
                        onSelect={select}
                        onDragEnd={nudge}
                        onScaleEnd={scaleBy}
                        onRotateEnd={rotateBy}
                        onDelete={remove}
                      />
                    );
                  })}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        borderWidth: 1.5,
                        borderColor: E.accent,
                        borderStyle: "dashed",
                        backgroundColor: `${E.accent}22`,
                      },
                      marqueeStyle,
                    ]}
                  />
                </Animated.View>
              </View>
              <Pressable
                onPress={() => setSheet("canvas")}
                style={{
                  position: "absolute",
                  right: 20,
                  bottom: 20,
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: E.chrome,
                  borderWidth: 1,
                  borderColor: E.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Crop color={E.text} size={19} />
              </Pressable>
            </>
          )}
        </View>

        {selected && !sheet ? (
          <View
            style={{
              backgroundColor: E.chrome,
              paddingHorizontal: 22,
              paddingTop: 12,
              paddingBottom: 6,
              gap: 10,
              borderTopWidth: 1,
              borderTopColor: E.border,
            }}
          >
            {isTextSel ? (
              <TextInput
                value={selText?.text ?? ""}
                accessibilityLabel="编辑水印文字"
                onChangeText={(v) => setText(selected.id, v)}
                placeholder="输入文字"
                placeholderTextColor={E.muted}
                style={{
                  color: E.text,
                  backgroundColor: E.chip,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  fontSize: 15,
                  fontWeight: "700",
                  borderWidth: 1,
                  borderColor: E.border,
                }}
              />
            ) : null}
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                alignItems: "center",
              }}
            >
              <CtxBtn
                icon={<SlidersHorizontal color={E.text} size={21} />}
                label="样式"
                onPress={() => setSheet("style")}
              />
              {isTextSel || isShapeSel ? (
                <CtxBtn
                  icon={<Palette color={E.text} size={21} />}
                  label="颜色"
                  onPress={() => setSheet("color")}
                />
              ) : null}
              <CtxBtn
                icon={<Copy color={E.text} size={20} />}
                label="复制"
                onPress={() => duplicate(selected.id)}
              />
              <CtxBtn
                icon={<Trash2 color={E.danger} size={20} />}
                label="删除"
                danger
                onPress={() => remove(selected.id)}
              />
            </View>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Text
                style={{
                  color: E.muted,
                  fontSize: 12,
                  fontWeight: "700",
                  width: 30,
                }}
              >
                大小
              </Text>
              <View style={{ flex: 1 }}>
                <Slider
                  value={sizeVal}
                  onChange={(v) =>
                    setScale(selected.id, sizeMin + v * (sizeMax - sizeMin))
                  }
                />
              </View>
            </View>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Text
                style={{
                  color: E.muted,
                  fontSize: 12,
                  fontWeight: "700",
                  width: 30,
                }}
              >
                透明
              </Text>
              <View style={{ flex: 1 }}>
                <Slider
                  value={selected.opacity ?? 1}
                  onChange={(v) => setOpacity(selected.id, v)}
                />
              </View>
            </View>
          </View>
        ) : null}

        {cloudMessage ? (
          <Text
            accessibilityRole="alert"
            style={{
              color: E.text,
              backgroundColor: E.chrome,
              paddingHorizontal: 16,
              paddingVertical: 10,
              fontSize: 12,
            }}
          >
            {cloudMessage}
          </Text>
        ) : null}
        <View
          style={{
            backgroundColor: E.chrome,
            borderTopWidth: 1,
            borderTopColor: E.border,
          }}
        >
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 22,
              paddingVertical: 12,
              gap: 24,
              alignItems: "center",
            }}
          >
            <RailBtn icon={Type} label="文字" onPress={() => addText()} />
            <RailBtn icon={ImagePlus} label="图片" onPress={onAddImage} />
            <RailBtn icon={LayoutGrid} label="平铺" onPress={() => addTile()} />
            <RailBtn
              icon={Square}
              label="形状"
              onPress={() => addShape("rect")}
            />
            <RailBtn icon={Paintbrush} label="画笔" onPress={onPaint} />
            <RailBtn
              icon={Crop}
              label="画布"
              onPress={() => setSheet("canvas")}
            />
          </ScrollView>
        </View>
      </SafeAreaView>

      {sheet === "style" && selected ? (
        <Inspector layer={selected} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "color" && selected ? (
        <ColorSheet layer={selected} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "canvas" ? (
        <CanvasSheet onPickBase={onPickBase} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "layers" ? (
        <LayerPanel onClose={() => setSheet(null)} />
      ) : null}

      {showSaveFlow ? (
        <SheetShell title="存为流程" onClose={() => setShowSaveFlow(false)}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 22,
              paddingBottom: 12,
              gap: 12,
            }}
          >
            <TextInput
              value={flowName}
              onChangeText={setFlowName}
              placeholder="流程名称（如：斜纹平铺·防盗款）"
              placeholderTextColor={E.muted}
              style={{
                color: E.text,
                backgroundColor: E.chip,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 11,
                fontSize: 15,
                fontWeight: "700",
                borderWidth: 1,
                borderColor: E.border,
              }}
            />
            <Text
              style={{
                color: E.muted,
                fontSize: 12,
                fontWeight: "600",
                lineHeight: 18,
              }}
            >
              {USE_REAL_API
                ? "保存到当前账号的私有云端草稿，换设备也可继续编辑和套用。目标图不会随流程上传。"
                : "保存到本设备后，可在水印坊替换目标图片和文字，一键套用。"}
            </Text>
            <FlowInputs
              choices={inputChoices}
              disabled={cloudSaving}
              onChange={(setting) =>
                setInputSettings((current) => [
                  ...current.filter((s) => s.layerId !== setting.layerId),
                  setting,
                ])
              }
            />
            {cloudMessage ? (
              <Text accessibilityRole="alert" style={{ color: E.text }}>
                {cloudMessage}
              </Text>
            ) : null}
            <Pressable
              onPress={onSaveFlow}
              accessibilityRole="button"
              accessibilityLabel="保存流程"
              disabled={cloudSaving}
              style={{
                alignItems: "center",
                paddingVertical: 13,
                borderRadius: 14,
                backgroundColor: E.accent,
              }}
            >
              <Text style={{ color: "#fff", fontSize: 15, fontWeight: "900" }}>
                {cloudSaving ? "正在保存…" : "保存流程"}
              </Text>
            </Pressable>
          </ScrollView>
        </SheetShell>
      ) : null}

      {saveUrl ? (
        <SaveImageSheet
          url={saveUrl}
          onClose={() => {
            URL.revokeObjectURL(saveUrl);
            setSaveUrl(null);
          }}
        />
      ) : null}

      {painting ? (
        <PaintSurface
          initial={painting.content}
          baseUrl={source?.uri ?? null}
          width={paintW}
          height={paintH}
          boxW={preview.w}
          boxH={preview.h}
          onDone={(content) => {
            if (!mounted.current || authClient.getEpoch() !== painting.epoch)
              return;
            savePaint(content, painting.layerId);
            setPainting(null);
          }}
          onCancel={() => setPainting(null)}
        />
      ) : null}
      {nativeExport ? (
        <>
          <Text
            accessibilityLiveRegion="polite"
            style={{
              position: "absolute",
              bottom: 100,
              alignSelf: "center",
              padding: 12,
              backgroundColor: E.panel,
              color: E.text,
            }}
          >
            正在导出图片…
          </Text>
          <View
            pointerEvents="none"
            style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
          >
            <RenderCanvas
              doc={nativeExport.resolved}
              exportId={nativeExport.id}
              dom={{ scrollEnabled: false, style: { width: 1, height: 1 } }}
              onExport={async (id, dataUrl, width, height) => {
                if (id !== nativeExport.id || exportClaim.current === id)
                  return;
                exportClaim.current = id;
                const assertCurrent = () => {
                  if (
                    !mounted.current ||
                    authClient.getEpoch() !== nativeExport.epoch
                  )
                    throw new Error("账号已切换，请重新导出");
                };
                try {
                  assertCurrent();
                  const result = await saveRenderedDataUrl(dataUrl, {
                    title: "lumio-watermark",
                    width,
                    height,
                    kind: "save",
                    assertCurrent,
                  });
                  assertCurrent();
                  notify("导出", result.message);
                } catch (e) {
                  if (
                    mounted.current &&
                    authClient.getEpoch() === nativeExport.epoch
                  )
                    notify(
                      "导出失败",
                      e instanceof Error ? e.message : "请重试",
                    );
                } finally {
                  exporting.current = false;
                  if (mounted.current) setNativeExport(null);
                }
              }}
              onError={async (id, message) => {
                if (id !== nativeExport.id) return;
                exporting.current = false;
                if (mounted.current) {
                  setNativeExport(null);
                  if (authClient.getEpoch() === nativeExport.epoch)
                    notify("导出失败", message);
                }
              }}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}
