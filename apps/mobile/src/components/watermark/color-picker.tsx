import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";

/**
 * 取色盘（客户反馈：没有色盘）。SV 方块 + 色相条，跨端（RN + Web）。
 * 输出 6 位 hex；拖动实时回调 onChange。
 */

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g] = [c, x];
  else if (h < 120) [r, g] = [x, c];
  else if (h < 180) [g, b] = [c, x];
  else if (h < 240) [g, b] = [x, c];
  else if (h < 300) [r, b] = [x, c];
  else [r, b] = [c, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function hsvToHex(h: number, s: number, v: number): string {
  return "#" + hsvToRgb(h, s, v).map((n) => n.toString(16).padStart(2, "0")).join("");
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})/i.exec(hex || "");
  let r = 255;
  let g = 255;
  let b = 255;
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  }
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let hh = 0;
  if (d) {
    if (max === r) hh = ((g - b) / d) % 6;
    else if (max === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    hh *= 60;
    if (hh < 0) hh += 360;
  }
  return { h: hh, s: max === 0 ? 0 : d / max, v: max };
}

const SV_H = 130;

export function ColorPicker({ color, onChange }: { color: string; onChange: (hex: string) => void }) {
  const [w, setW] = useState(0);
  const hsv = useMemo(() => hexToHsv(color), [color]);
  const hueHex = useMemo(() => hsvToHex(hsv.h, 1, 1), [hsv.h]);

  const pickSV = (x: number, y: number) => {
    if (w <= 0) return;
    onChange(hsvToHex(hsv.h, clamp01(x / w), clamp01(1 - y / SV_H)));
  };
  const pickHue = (x: number) => {
    if (w <= 0) return;
    onChange(hsvToHex(clamp01(x / w) * 360, hsv.s || 1, hsv.v || 1));
  };
  const svPan = Gesture.Pan()
    .onBegin((e) => runOnJS(pickSV)(e.x, e.y))
    .onUpdate((e) => runOnJS(pickSV)(e.x, e.y));
  const huePan = Gesture.Pan()
    .onBegin((e) => runOnJS(pickHue)(e.x))
    .onUpdate((e) => runOnJS(pickHue)(e.x));

  return (
    <View style={{ gap: 8 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <GestureDetector gesture={svPan}>
        <View style={{ height: SV_H, borderRadius: 10, overflow: "hidden" }}>
          <LinearGradient colors={["#ffffff", hueHex]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={["rgba(0,0,0,0)", "#000000"]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
          {w > 0 ? (
            <View style={{ position: "absolute", left: hsv.s * w - 8, top: (1 - hsv.v) * SV_H - 8, width: 16, height: 16, borderRadius: 8, borderWidth: 2.5, borderColor: "#fff", backgroundColor: color }} />
          ) : null}
        </View>
      </GestureDetector>
      <GestureDetector gesture={huePan}>
        <View style={{ height: 18, borderRadius: 9, overflow: "hidden" }}>
          <LinearGradient colors={["#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ff0000"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          {w > 0 ? <View style={{ position: "absolute", left: (hsv.h / 360) * w - 3, top: -1, width: 6, height: 20, borderRadius: 3, borderWidth: 2, borderColor: "#fff" }} /> : null}
        </View>
      </GestureDetector>
    </View>
  );
}
