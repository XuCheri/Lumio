import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
} from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { Brush, Droplets, Eraser, Lock, Undo2 } from "lucide-react-native";

import { Slider } from "@/components/watermark/panels";
import { E } from "@/components/watermark/theme";
import { displayFont, softCardEdge } from "@/theme/tokens";

/**
 * 画师绘制表面（P0/P1，纯 canvas2d，仅 Web）。透明栅格层上：
 * 画笔 / 橡皮(擦脸) / 保护透明度(alpha lock=source-atop) / 撤销 /
 * 按不透明度选区填色(source-in) / 选区描边(轮廓环) / 清空。
 * 结果是一张透明 PNG（不含底图；底图仅作参考底衬）。原生端走 Skia（P2）。
 * 模型：离屏 baseCanvas 存已提交像素（同步），undoStack 存快照 PNG。
 */

export interface PaintSurfaceProps {
  seedUrl?: string | null;
  baseUrl?: string | null;
  width: number;
  height: number;
  boxW: number;
  boxH: number;
  onDone: (dataUrl: string) => void;
  onCancel: () => void;
}

interface Stroke {
  tool: "brush" | "eraser" | "blur";
  alphaLock: boolean;
  color: string;
  size: number;
  points: { x: number; y: number }[];
}

const SMIN = 0.006;
const SMAX = 0.14;
const PALETTE = [
  "#6AB6D1",
  "#ffffff",
  "#000000",
  "#8FCBDD",
  "#86D9EA",
  "#F4C95D",
  "#3FC79A",
  "#FF6B6B",
];
const UNDO_MAX = 40;

function ToolChip({
  on,
  label,
  icon,
  onPress,
}: {
  on: boolean;
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 13,
        paddingVertical: 9,
        borderRadius: 12,
        backgroundColor: on ? E.accent : E.chip,
      }}
    >
      {icon}
      <Text
        style={{ color: on ? "#fff" : E.text, fontWeight: "800", fontSize: 13 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
function OpBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 12,
        backgroundColor: E.chip,
        borderWidth: 1,
        borderColor: E.border,
      }}
    >
      <Text style={{ color: E.text, fontWeight: "800", fontSize: 13 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function PaintSurface({
  seedUrl,
  baseUrl,
  width,
  height,
  boxW,
  boxH,
  onDone,
  onCancel,
}: PaintSurfaceProps) {
  const displayRef = useRef<HTMLCanvasElement | null>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null); // 离屏：已提交像素
  const blurRef = useRef<HTMLCanvasElement | null>(null); // 离屏：模糊后的底图（模糊画笔用）
  const undoStack = useRef<string[]>([]);
  const current = useRef<Stroke | null>(null);
  const [tool, setTool] = useState<"brush" | "eraser" | "blur">("brush");
  const [alphaLock, setAlphaLock] = useState(false);
  const [color, setColor] = useState(PALETTE[0]);
  const [sizeRatio, setSizeRatio] = useState(0.04);
  const [count, setCount] = useState(0);

  const brushPx = Math.max(1, sizeRatio * Math.min(width, height));

  const ensureBase = () => {
    if (!baseRef.current) {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      baseRef.current = c;
    }
    return baseRef.current;
  };
  const gcoFor = (s: Stroke): GlobalCompositeOperation =>
    s.tool === "eraser"
      ? "destination-out"
      : s.alphaLock
        ? "source-atop"
        : "source-over";
  const strokePath = (ctx: CanvasRenderingContext2D, s: Stroke) => {
    ctx.lineWidth = s.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (s.points.length === 1) {
      const p = s.points[0];
      ctx.beginPath();
      ctx.arc(p.x, p.y, s.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      s.points.forEach((p, i) =>
        i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
      );
      ctx.stroke();
    }
  };
  const drawStroke = (ctx: CanvasRenderingContext2D, s: Stroke) => {
    // #11 模糊画笔：把模糊底图按笔画蒙版贴到本层（模糊条/打码）
    if (s.tool === "blur") {
      if (!blurRef.current) return;
      const tmp = document.createElement("canvas");
      tmp.width = width;
      tmp.height = height;
      const tctx = tmp.getContext("2d");
      if (!tctx) return;
      tctx.strokeStyle = "#000";
      tctx.fillStyle = "#000";
      strokePath(tctx, s);
      tctx.globalCompositeOperation = "source-in";
      tctx.drawImage(blurRef.current, 0, 0);
      ctx.drawImage(tmp, 0, 0);
      return;
    }
    ctx.save();
    ctx.globalCompositeOperation = gcoFor(s);
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    strokePath(ctx, s);
    ctx.restore();
  };
  const blit = () => {
    const d = displayRef.current?.getContext("2d");
    if (!d) return;
    d.clearRect(0, 0, width, height);
    if (baseRef.current) d.drawImage(baseRef.current, 0, 0);
    if (current.current) drawStroke(d, current.current);
  };
  // 快照用 toBlob + objectURL：不阻塞主线程、不持有几十 MB 的 dataURL 字符串（审查 perf：每笔卡 100-300ms）
  const snapshot = () => {
    baseRef.current?.toBlob((b) => {
      if (!b) return;
      undoStack.current.push(URL.createObjectURL(b));
      if (undoStack.current.length > UNDO_MAX) {
        const dropped = undoStack.current.shift();
        if (dropped?.startsWith("blob:")) URL.revokeObjectURL(dropped);
      }
      setCount(undoStack.current.length);
    }, "image/png");
  };
  const loadInto = (url: string, cb?: () => void) => {
    const base = ensureBase();
    const img = new window.Image();
    img.onload = () => {
      const ctx = base.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
      }
      cb?.();
    };
    img.src = url;
  };

  useEffect(() => {
    ensureBase();
    if (seedUrl)
      loadInto(seedUrl, () => {
        snapshot();
        blit();
      });
    else {
      snapshot();
      blit();
    }
    const stack = undoStack.current;
    return () => {
      for (const u of stack) if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 预生成模糊底图（模糊画笔用）：底图高斯模糊到作图分辨率
  useEffect(() => {
    if (!baseUrl) return;
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.filter = `blur(${Math.max(2, Math.round(Math.min(width, height) * 0.025))}px)`;
        ctx.drawImage(img, 0, 0, width, height);
        ctx.filter = "none";
      }
      blurRef.current = c;
    };
    img.src = baseUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toXY = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * width,
      y: ((e.clientY - r.top) / r.height) * height,
    };
  };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    current.current = {
      tool,
      alphaLock,
      color,
      size: brushPx,
      points: [toXY(e)],
    };
    blit();
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!current.current) return;
    current.current.points.push(toXY(e));
    blit();
  };
  const onUp = () => {
    if (!current.current) return;
    const ctx = ensureBase().getContext("2d");
    if (ctx) drawStroke(ctx, current.current);
    current.current = null;
    snapshot();
    blit();
  };
  const undo = () => {
    if (undoStack.current.length <= 1) return;
    undoStack.current.pop();
    setCount(undoStack.current.length);
    loadInto(undoStack.current[undoStack.current.length - 1], blit);
  };

  /** 烘焙操作：对 baseCanvas 就地应用 fn（读自身内容→重绘），推快照 */
  const bake = (
    fn: (ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement) => void,
  ) => {
    const cv = ensureBase();
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    fn(ctx, cv);
    snapshot();
    blit();
  };
  const snapshotOf = (cv: HTMLCanvasElement) => {
    const c = document.createElement("canvas");
    c.width = cv.width;
    c.height = cv.height;
    c.getContext("2d")?.drawImage(cv, 0, 0);
    return c;
  };
  // #13 按不透明度选区 + 填色：把已画部分整体换成当前色（保留 alpha 形状）
  const doFill = () =>
    bake((ctx, cv) => {
      const src = snapshotOf(cv);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(src, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = "source-over";
    });
  // #14 选区描边：沿已画部分的 alpha 边缘描一圈当前色
  const doOutline = () =>
    bake((ctx, cv) => {
      const src = snapshotOf(cv);
      const sil = document.createElement("canvas");
      sil.width = cv.width;
      sil.height = cv.height;
      const sctx = sil.getContext("2d");
      if (!sctx) return;
      sctx.drawImage(src, 0, 0);
      sctx.globalCompositeOperation = "source-in";
      sctx.fillStyle = color;
      sctx.fillRect(0, 0, cv.width, cv.height);
      const r = Math.max(2, brushPx / 2);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const N = 24;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        ctx.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.drawImage(src, 0, 0);
    });
  const doClear = () =>
    bake((ctx, cv) => ctx.clearRect(0, 0, cv.width, cv.height));

  const done = () => onDone(ensureBase().toDataURL("image/png"));

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 40,
        backgroundColor: E.screen,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 22,
          paddingVertical: 14,
          backgroundColor: E.chrome,
        }}
      >
        <Pressable onPress={onCancel} hitSlop={8}>
          <Text style={{ color: E.muted, fontSize: 15, fontWeight: "800" }}>
            取消
          </Text>
        </Pressable>
        <Text
          style={{
            color: E.text,
            fontSize: 15,
            fontWeight: "900",
            fontFamily: displayFont,
          }}
        >
          绘制层
        </Text>
        <Pressable onPress={done} hitSlop={8}>
          <Text style={{ color: E.accent, fontSize: 15, fontWeight: "900" }}>
            完成
          </Text>
        </Pressable>
      </View>

      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 22,
          backgroundColor: E.canvas,
        }}
      >
        <View
          style={{
            width: boxW,
            height: boxH,
            overflow: "hidden",
            backgroundColor: "#000",
            ...softCardEdge(6),
          }}
        >
          {baseUrl ? (
            <Image
              source={{ uri: baseUrl }}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: boxW,
                height: boxH,
              }}
              contentFit="fill"
            />
          ) : null}
          <canvas
            ref={displayRef}
            width={width}
            height={height}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            style={
              {
                position: "absolute",
                left: 0,
                top: 0,
                width: "100%",
                height: "100%",
                touchAction: "none",
                cursor: "crosshair",
              } as CSSProperties
            }
          />
        </View>
      </View>

      <View
        style={{
          backgroundColor: E.chrome,
          paddingTop: 12,
          paddingBottom: 22,
          gap: 12,
        }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: 10,
            paddingHorizontal: 16,
            alignItems: "center",
          }}
        >
          <ToolChip
            on={tool === "brush"}
            label="画笔"
            icon={
              <Brush color={tool === "brush" ? "#fff" : E.text} size={17} />
            }
            onPress={() => setTool("brush")}
          />
          <ToolChip
            on={tool === "eraser"}
            label="橡皮"
            icon={
              <Eraser color={tool === "eraser" ? "#fff" : E.text} size={17} />
            }
            onPress={() => setTool("eraser")}
          />
          {baseUrl ? (
            <ToolChip
              on={tool === "blur"}
              label="模糊"
              icon={
                <Droplets color={tool === "blur" ? "#fff" : E.text} size={17} />
              }
              onPress={() => setTool("blur")}
            />
          ) : null}
          <ToolChip
            on={alphaLock}
            label="锁透明"
            icon={<Lock color={alphaLock ? "#fff" : E.text} size={16} />}
            onPress={() => setAlphaLock((v) => !v)}
          />
        </ScrollView>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 16,
          }}
        >
          <Text
            style={{
              color: E.muted,
              fontSize: 12,
              fontWeight: "700",
              width: 30,
            }}
          >
            粗细
          </Text>
          <View style={{ flex: 1 }}>
            <Slider
              value={(sizeRatio - SMIN) / (SMAX - SMIN)}
              onChange={(v) => setSizeRatio(SMIN + v * (SMAX - SMIN))}
            />
          </View>
        </View>
        <View
          style={{
            flexDirection: "row",
            gap: 10,
            paddingHorizontal: 16,
            flexWrap: "wrap",
          }}
        >
          {PALETTE.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: c,
                borderWidth: color.toLowerCase() === c.toLowerCase() ? 3 : 1,
                borderColor:
                  color.toLowerCase() === c.toLowerCase() ? E.accent : E.border,
              }}
            />
          ))}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: 10,
            paddingHorizontal: 16,
            alignItems: "center",
          }}
        >
          <Pressable
            onPress={undo}
            disabled={count <= 1}
            style={{
              opacity: count > 1 ? 1 : 0.35,
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 12,
              backgroundColor: E.chip,
              borderWidth: 1,
              borderColor: E.border,
            }}
          >
            <Undo2 color={E.text} size={16} />
            <Text style={{ color: E.text, fontWeight: "800", fontSize: 13 }}>
              撤销
            </Text>
          </Pressable>
          <OpBtn label="描边" onPress={doOutline} />
          <OpBtn label="填色" onPress={doFill} />
          <OpBtn label="清空" onPress={doClear} />
        </ScrollView>
      </View>
    </View>
  );
}
