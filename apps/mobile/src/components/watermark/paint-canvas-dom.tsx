"use dom";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  PaintOperations,
  WatermarkPaintContent,
  PAINT_MAX_OPERATIONS,
  PAINT_MAX_POINTS,
  type PaintOperation,
  type PaintStroke,
} from "@lumio/shared";
import { createPaintCanvas } from "@lumio/shared/browser-paint";
import { loadImage } from "@lumio/shared/browser-watermark";
import { E } from "./theme";
import { postCanvasMessage } from "@/lib/watermark/canvas-messages";

// This local DOM component receives pixels and commands only; no account/session/native module bridge.
export default function PaintCanvas({
  initial,
  baseUrl,
  width,
  height,
  boxW,
  boxH,
  onDone,
  onCancel,
  nativeFailure,
}: {
  initial: WatermarkPaintContent;
  baseUrl: string | null;
  width: number;
  height: number;
  boxW: number;
  boxH: number;
  onDone: (content: WatermarkPaintContent) => Promise<void>;
  onCancel: () => Promise<void>;
  nativeFailure?: { revision: number; message: string };
  dom?: import("expo/dom").DOMProps;
}) {
  const display = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState({ width: boxW, height: boxH });
  const renderer = useRef<ReturnType<typeof createPaintCanvas> | null>(null);
  const history = useRef<PaintOperation[]>(initial.operations);
  const cursor = useRef(initial.operations.length);
  const active = useRef<{ id: number; stroke: PaintStroke } | null>(null);
  const frame = useRef<number | null>(null);
  const resource = useMemo(
    () => ({ width, height, baseUrl, seedAssetRef: initial.seedAssetRef }),
    [width, height, baseUrl, initial.seedAssetRef],
  );
  const [loaded, setLoaded] = useState<typeof resource | null>(null);
  const ready = loaded === resource;
  const [historyView, setHistoryView] = useState({
    cursor: initial.operations.length,
    length: initial.operations.length,
    revision: 0,
  });
  const [error, setError] = useState("");
  const [tool, setTool] = useState<PaintStroke["tool"]>("brush");
  const [alphaLock, setAlphaLock] = useState(false);
  const [color, setColor] = useState("#6AB6D1");
  const [sizeRatio, setSizeRatio] = useState(0.04);
  const [submittedRevision, setSubmittedRevision] = useState<number | null>(
    null,
  );
  const finishing =
    submittedRevision !== null &&
    submittedRevision === (nativeFailure?.revision ?? 0);
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setAvailable({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
    });
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  const blit = useCallback(() => {
    const ctx = display.current?.getContext("2d"),
      engine = renderer.current;
    if (!ctx || !engine) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(engine.canvas, 0, 0);
    if (active.current) engine.apply(active.current.stroke, ctx);
  }, [width, height]);
  const requestBlit = () => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      try {
        blit();
      } catch (e) {
        active.current = null;
        setError(e instanceof Error ? e.message : "绘制失败");
        blit();
      }
    });
  };
  useEffect(() => {
    let alive = true;
    Promise.all([
      resource.seedAssetRef ? loadImage(resource.seedAssetRef) : undefined,
      resource.baseUrl ? loadImage(resource.baseUrl) : undefined,
    ])
      .then(([seed, base]) => {
        if (!alive) return;
        const engine = createPaintCanvas({
          width: resource.width,
          height: resource.height,
          seed,
          base,
        });
        renderer.current = engine;
        engine.render(history.current.slice(0, cursor.current));
        blit();
        setError("");
        setLoaded(resource);
      })
      .catch(() => {
        if (alive) setError("绘制素材加载失败，请取消后重新选择图片");
      });
    return () => {
      alive = false;
      active.current = null;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [resource, blit]);

  const update = (next: PaintOperation[], nextCursor = next.length) => {
    const parsed = PaintOperations.safeParse(next.slice(0, nextCursor));
    if (!parsed.success) {
      setError("本绘制层已达到笔画上限，请完成后新建绘制层");
      return;
    }
    try {
      renderer.current!.render(parsed.data);
      history.current = next;
      cursor.current = nextCursor;
      setHistoryView((view) => ({
        cursor: nextCursor,
        length: next.length,
        revision: view.revision + 1,
      }));
      setError("");
      blit();
    } catch (e) {
      setError(e instanceof Error ? e.message : "绘制失败，请重试");
    }
  };
  const commit = (op: PaintOperation) =>
    update([...history.current.slice(0, cursor.current), op]);
  const point = (event: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    const q = (v: number) =>
      Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
    return [
      q((event.clientX - rect.left) / rect.width),
      q((event.clientY - rect.top) / rect.height),
    ];
  };
  const cancelStroke = () => {
    active.current = null;
    requestBlit();
  };
  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (
      !ready ||
      finishing ||
      active.current ||
      !event.isPrimary ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    if (tool === "blur" && !baseUrl) {
      setError("请先选择目标图，再使用模糊画笔");
      return;
    }
    active.current = {
      id: event.pointerId,
      stroke: {
        kind: "stroke",
        tool,
        alphaLock,
        color,
        sizeRatio,
        points: [point(event)],
      },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setError("");
    requestBlit();
  };
  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const current = active.current;
    if (!current || current.id !== event.pointerId) return;
    event.preventDefault();
    const p = point(event),
      last = current.stroke.points[current.stroke.points.length - 1]!;
    if (Math.hypot((p[0] - last[0]) * width, (p[1] - last[1]) * height) < 1)
      return;
    if (current.stroke.points.length >= PAINT_MAX_POINTS) {
      cancelStroke();
      setError("这笔过长，已取消；请分段绘制");
      return;
    }
    current.stroke.points.push(p);
    requestBlit();
  };
  const pointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const current = active.current;
    if (!current || current.id !== event.pointerId) return;
    pointerMove(event);
    if (!active.current) return;
    active.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    commit(current.stroke);
  };
  const finish = async () => {
    if (!ready || active.current || finishing) return;
    setSubmittedRevision(nativeFailure?.revision ?? 0);
    try {
      const content = WatermarkPaintContent.parse({
        ...initial,
        operations: history.current.slice(0, cursor.current),
      });
      if (!postCanvasMessage({ type: "lumio.paint.done", data: content }))
        await onDone(content);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存绘制失败，请重试");
      setSubmittedRevision(null);
    }
  };
  const palette = [
    "#6AB6D1",
    "#ffffff",
    "#000000",
    "#8FCBDD",
    "#86D9EA",
    "#F4C95D",
    "#3FC79A",
    "#FF6B6B",
  ];
  const fit = Math.max(
    0.001,
    Math.min(
      boxW / width,
      boxH / height,
      available.width / width,
      available.height / height,
    ),
  );
  return (
    <main
      className="lumio-paint"
      data-testid="paint-editor"
      data-revision={historyView.revision}
      style={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        background: E.screen,
        color: E.text,
        fontFamily: "system-ui, sans-serif",
        userSelect: "none",
      }}
    >
      <style>{`html,body,#root{margin:0;height:100%;background:transparent}.lumio-paint button,.lumio-paint input{font:inherit}.lumio-paint button{cursor:pointer;border:1px solid ${E.border};border-radius:10px;padding:9px 12px;background:${E.chip};color:${E.text}}.lumio-paint button:disabled{opacity:.4;cursor:default}.lumio-paint button[aria-pressed=true]{background:${E.accent};color:#071015}.lumio-paint button:focus-visible,.lumio-paint input:focus-visible{outline:2px solid ${E.accent};outline-offset:2px}`}</style>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 16px",
          background: E.chrome,
        }}
      >
        <button
          onClick={() => {
            cancelStroke();
            if (!postCanvasMessage({ type: "lumio.paint.cancel" }))
              void onCancel();
          }}
          disabled={finishing}
        >
          取消绘制
        </button>
        <strong>绘制水印</strong>
        <button onClick={() => void finish()} disabled={!ready || finishing}>
          {finishing ? "保存中…" : "完成绘制"}
        </button>
      </header>
      <div
        ref={stage}
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          padding: 12,
        }}
      >
        <div
          style={{
            position: "relative",
            width: width * fit,
            height: height * fit,
            flexShrink: 0,
            background: E.canvas,
          }}
        >
          {baseUrl ? (
            <img
              alt="绘制参考图"
              src={baseUrl}
              draggable={false}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                pointerEvents: "none",
              }}
            />
          ) : null}
          <canvas
            ref={display}
            width={width}
            height={height}
            role="img"
            aria-label="水印绘制画布"
            data-testid="paint-canvas"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={cancelStroke}
            onLostPointerCapture={cancelStroke}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              display: "block",
              position: "relative",
              width: "100%",
              height: "100%",
              touchAction: "none",
              cursor: "crosshair",
            }}
          />
        </div>
      </div>
      <footer
        style={{
          padding: "12px 16px max(14px, env(safe-area-inset-bottom))",
          display: "grid",
          gap: 12,
          background: E.chrome,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {(
            [
              ["brush", "画笔"],
              ["eraser", "橡皮"],
              ["blur", "模糊"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={tool === key}
              onClick={() => setTool(key)}
            >
              {label}
            </button>
          ))}
          <button
            aria-pressed={alphaLock}
            onClick={() => setAlphaLock(!alphaLock)}
          >
            保护透明度
          </button>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 12 }}>
          笔刷大小{" "}
          <input
            aria-label="笔刷大小"
            type="range"
            min="0.006"
            max="0.14"
            step="0.001"
            value={sizeRatio}
            onChange={(e) => setSizeRatio(Number(e.target.value))}
            style={{ flex: 1, accentColor: E.accent }}
          />
        </label>
        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {palette.map((c) => (
            <button
              key={c}
              aria-label={`画笔颜色 ${c}`}
              aria-pressed={color.toLowerCase() === c.toLowerCase()}
              onClick={() => setColor(c)}
              style={{
                width: 28,
                height: 28,
                padding: 0,
                background: c,
                border: `2px solid ${color.toLowerCase() === c.toLowerCase() ? E.text : E.border}`,
              }}
            />
          ))}
          <input
            aria-label="自选画笔颜色"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            style={{
              width: 32,
              height: 28,
              padding: 0,
              border: 0,
              background: "transparent",
            }}
          />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            disabled={!ready || historyView.cursor === 0}
            onClick={() => update(history.current, cursor.current - 1)}
          >
            撤销笔画
          </button>
          <button
            disabled={!ready || historyView.cursor >= historyView.length}
            onClick={() => update(history.current, cursor.current + 1)}
          >
            重做笔画
          </button>
          <button
            disabled={!ready}
            onClick={() => commit({ kind: "outline", color, sizeRatio })}
          >
            描边
          </button>
          <button
            disabled={!ready}
            onClick={() => commit({ kind: "fill", color })}
          >
            填色
          </button>
          <button disabled={!ready} onClick={() => commit({ kind: "clear" })}>
            清空
          </button>
        </div>
        <div
          role={
            error || (!finishing && nativeFailure?.message) ? "alert" : "status"
          }
          style={{
            fontSize: 12,
            color:
              error || (!finishing && nativeFailure?.message)
                ? E.danger
                : E.muted,
          }}
        >
          {error ||
            (!finishing && nativeFailure?.message) ||
            (!ready
              ? "正在载入绘制素材…"
              : `${historyView.cursor} / ${PAINT_MAX_OPERATIONS} 步 · 模糊会应用到每次套用的新图片`)}
        </div>
      </footer>
    </main>
  );
}
