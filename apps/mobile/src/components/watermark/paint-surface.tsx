import { useEffect } from "react";
import { Alert } from "react-native";

/**
 * 原生端绘制占位：画笔走 Skia（P2）。当前仅 H5 支持（paint-surface.web.tsx）。
 * Metro 平台解析：web 用 .web.tsx，原生用本文件。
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

export function PaintSurface({ onCancel }: PaintSurfaceProps) {
  useEffect(() => {
    Alert.alert("绘制", "画笔功能目前仅 H5 支持，原生端稍后接入。");
    onCancel();
  }, [onCancel]);
  return null;
}
