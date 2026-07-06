import { LinearGradient } from "expo-linear-gradient";
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";

import { gradients } from "@/theme/tokens";

/**
 * 插画风场景背景(占位)。真实上线用美术生成的插画图替换,结构/层次不变。
 * 「潮汐少女」核心手法:插画背景 + 前景毛玻璃/半透明卡片,取代纯色底。
 * - abyss:深海荧光(抽卡出货页,深色让糖果卡跳出来)
 * - tide :黄昏潮汐(首页等亮色场景)
 */

function Jelly({ x, y, size, fill, stroke }: { x: number; y: number; size: number; fill: string; stroke: string }) {
  return (
    <View style={{ position: "absolute", left: x, top: y, opacity: 0.6 }}>
      <Svg width={size} height={size * 1.5} viewBox="0 0 60 90">
        <Path d="M8 30a22 22 0 0 1 44 0q0 8 -6 10l-32 0q-6 -2 -6 -10Z" fill={fill} />
        <G stroke={stroke} strokeWidth={3} fill="none" strokeLinecap="round">
          <Path d="M16 40q-2 20 3 40" />
          <Path d="M30 42q0 22 0 42" />
          <Path d="M44 40q2 20 -3 40" />
        </G>
      </Svg>
    </View>
  );
}

function Star({ x, y, s = 6, c = "#fff" }: { x: number; y: number; s?: number; c?: string }) {
  return <View style={{ position: "absolute", left: `${x}%`, top: `${y}%`, width: s, height: s, borderRadius: s, backgroundColor: c, opacity: 0.85 }} />;
}

export function SceneBackground({ variant = "tide" }: { variant?: "abyss" | "tide" }) {
  const abyss = variant === "abyss";
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }} pointerEvents="none">
      <LinearGradient
        colors={abyss ? gradients.abyss : gradients.tideSky}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      {/* 星 */}
      <Star x={10} y={9} c={abyss ? "#CFFBF6" : "#fff"} />
      <Star x={38} y={5} s={5} c="#fff" />
      <Star x={64} y={11} s={5} c={abyss ? "#FFE6F2" : "#fff"} />
      <Star x={86} y={7} c="#fff" />
      <Star x={22} y={20} s={5} c={abyss ? "#CFFBF6" : "#fff"} />
      <Star x={80} y={24} s={5} c="#fff" />
      {/* 光晕 */}
      <View
        style={{
          position: "absolute",
          top: abyss ? -40 : -30,
          alignSelf: "center",
          width: abyss ? 260 : 150,
          height: abyss ? 300 : 150,
          borderRadius: 999,
          backgroundColor: abyss ? "rgba(255,231,168,0.28)" : "rgba(255,231,168,0.55)",
        }}
      />
      {/* 水母 */}
      <Jelly x={26} y={abyss ? 150 : 190} size={44} fill={abyss ? "rgba(200,250,245,0.85)" : "rgba(200,250,245,0.8)"} stroke="rgba(160,240,235,0.9)" />
      <Jelly x={280} y={abyss ? 110 : 150} size={32} fill="rgba(255,215,238,0.82)" stroke="rgba(255,180,220,0.9)" />
    </View>
  );
}
