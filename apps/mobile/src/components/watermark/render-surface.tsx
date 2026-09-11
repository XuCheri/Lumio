import type { ComponentProps } from "react";
import { readCanvasMessage } from "@/lib/watermark/canvas-messages";
import RenderCanvas from "./render-canvas-dom";

/** Receive terminal export events without replying to a potentially unmounted canvas. */
export default function RenderSurface(
  props: ComponentProps<typeof RenderCanvas>,
) {
  return (
    <RenderCanvas
      {...props}
      dom={{
        ...props.dom,
        onMessage(event: { nativeEvent: { data: string } }) {
          void (async () => {
            try {
              const message = readCanvasMessage(event.nativeEvent.data);
              if (
                message?.type === "lumio.render.done" &&
                message.data.id === props.exportId
              ) {
                const { id, dataUrl, width, height } = message.data;
                await props.onExport?.(id, dataUrl, width, height);
              } else if (
                message?.type === "lumio.render.error" &&
                message.data.id === props.exportId
              ) {
                await props.onError?.(message.data.id, message.data.message);
              }
            } catch (error) {
              if (props.exportId)
                await props.onError?.(
                  props.exportId,
                  error instanceof Error ? error.message : "画布结果无法读取",
                );
            }
          })();
        },
      }}
    />
  );
}
