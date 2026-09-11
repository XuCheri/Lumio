"use dom";

import { useEffect, useRef, useState } from "react";
import type { ResolvedDoc } from "@lumio/shared";
import { renderResolvedToCanvas } from "@lumio/shared/browser-watermark";
import { postCanvasMessage } from "@/lib/watermark/canvas-messages";

export default function RenderCanvas({
  doc,
  exportId,
  onExport,
  onError,
}: {
  doc: ResolvedDoc;
  exportId?: string;
  onExport?: (
    id: string,
    dataUrl: string,
    width: number,
    height: number,
  ) => Promise<void>;
  onError?: (id: string, message: string) => Promise<void>;
  dom?: import("expo/dom").DOMProps;
}) {
  const visible = useRef<HTMLCanvasElement>(null);
  const delivered = useRef<string | null>(null);
  const callbacks = useRef({ onExport, onError });
  useEffect(() => {
    callbacks.current = { onExport, onError };
  }, [onExport, onError]);
  const [failure, setFailure] = useState<{
    doc: ResolvedDoc;
    exportId?: string;
    message: string;
  } | null>(null);
  const error =
    failure?.doc === doc && failure.exportId === exportId
      ? failure.message
      : "";
  useEffect(() => {
    let alive = true;
    const shown = visible.current?.getContext("2d");
    shown?.clearRect(0, 0, shown.canvas.width, shown.canvas.height);
    void renderResolvedToCanvas(doc)
      .then(async (canvas) => {
        try {
          if (!alive) return;
          setFailure(null);
          if (exportId) {
            if (delivered.current === exportId) return;
            delivered.current = exportId;
            const dataUrl = canvas.toDataURL("image/png");
            if (
              !postCanvasMessage({
                type: "lumio.render.done",
                data: {
                  id: exportId,
                  dataUrl,
                  width: canvas.width,
                  height: canvas.height,
                },
              })
            )
              await callbacks.current.onExport?.(
                exportId,
                dataUrl,
                canvas.width,
                canvas.height,
              );
          } else if (visible.current) {
            visible.current.width = canvas.width;
            visible.current.height = canvas.height;
            visible.current.getContext("2d")!.drawImage(canvas, 0, 0);
          }
        } finally {
          canvas.width = canvas.height = 1;
        }
      })
      .catch(async (e) => {
        if (!alive) return;
        const message =
          e instanceof Error ? e.message : "无法绘制预览，请重新读取流程";
        setFailure({ doc, exportId, message });
        if (
          exportId &&
          !postCanvasMessage({
            type: "lumio.render.error",
            data: { id: exportId, message },
          })
        )
          await callbacks.current.onError?.(exportId, message);
      });
    return () => {
      alive = false;
    };
  }, [doc, exportId]);
  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <style>{`html,body,#root{margin:0;height:100%;background:transparent}`}</style>
      <canvas
        ref={visible}
        aria-label="水印绘制预览"
        style={{ display: "block", width: "100%", height: "100%" }}
      />
      {error ? (
        <span
          role="alert"
          style={{
            position: "absolute",
            inset: 0,
            color: "#FF7A7A",
            fontSize: 12,
          }}
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}
