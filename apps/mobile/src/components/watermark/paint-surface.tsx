import { SafeAreaView } from "react-native-safe-area-context";
import { useState } from "react";
import { Modal } from "react-native";
import type { WatermarkPaintContent } from "@lumio/shared";
import { readCanvasMessage } from "@/lib/watermark/canvas-messages";
import PaintCanvas from "./paint-canvas-dom";
export interface PaintSurfaceProps {
  initial: WatermarkPaintContent;
  baseUrl?: string | null;
  width: number;
  height: number;
  boxW: number;
  boxH: number;
  onDone: (content: WatermarkPaintContent) => void;
  onCancel: () => void;
}

export function PaintSurface(props: PaintSurfaceProps) {
  const [failure, setFailure] = useState({ revision: 0, message: "" });
  return (
    <Modal
      visible
      animationType="none"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={props.onCancel}
    >
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        accessibilityViewIsModal
        style={{
          flex: 1,
          backgroundColor: "#0B141A",
        }}
      >
        <PaintCanvas
          initial={props.initial}
          baseUrl={props.baseUrl ?? null}
          width={props.width}
          height={props.height}
          boxW={props.boxW}
          boxH={props.boxH}
          onDone={async (content) => props.onDone(content)}
          onCancel={async () => props.onCancel()}
          nativeFailure={failure}
          dom={{
            scrollEnabled: false,
            style: { flex: 1, backgroundColor: "transparent" },
            onMessage(event: { nativeEvent: { data: string } }) {
              try {
                const message = readCanvasMessage(event.nativeEvent.data);
                if (message?.type === "lumio.paint.done")
                  props.onDone(message.data);
                else if (message?.type === "lumio.paint.cancel")
                  props.onCancel();
              } catch (error) {
                setFailure((previous) => ({
                  revision: previous.revision + 1,
                  message:
                    error instanceof Error
                      ? error.message
                      : "绘制未保存，请重试",
                }));
              }
            },
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}
