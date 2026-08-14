import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "react-native";

import { gradients } from "@/theme/tokens";

/**
 * 雾感画册背景：冷雾渐变、极淡水纹和大字号品牌暗纹。
 * 背景负责形成层次，内容表面尽量不再依赖实体卡片边界。
 */

function Bubble({
  x,
  y,
  size,
  abyss = false,
}: {
  x: number;
  y: number;
  size: number;
  abyss?: boolean;
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: `${x}%`,
        top: `${y}%`,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: abyss
          ? "rgba(164,224,240,0.12)"
          : "rgba(112,190,214,0.075)",
        backgroundColor: abyss
          ? "rgba(124,207,229,0.05)"
          : "rgba(255,255,255,0.1)",
      }}
    />
  );
}

function Glint({ x, y, s = 5 }: { x: number; y: number; s?: number }) {
  return (
    <View
      style={{
        position: "absolute",
        left: `${x}%`,
        top: `${y}%`,
        width: s,
        height: s,
        borderRadius: s,
        backgroundColor: "#fff",
        opacity: 0.52,
      }}
    />
  );
}

export function SceneBackground({
  variant = "tide",
}: {
  variant?: "abyss" | "tide";
}) {
  const abyss = variant === "abyss";
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        overflow: "hidden",
      }}
      pointerEvents="none"
    >
      <LinearGradient
        colors={abyss ? gradients.abyss : gradients.tideSky}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View
        style={{
          position: "absolute",
          top: abyss ? -80 : -110,
          left: -60,
          width: abyss ? 300 : 330,
          height: abyss ? 300 : 330,
          borderRadius: 999,
          backgroundColor: abyss
            ? "rgba(109,199,224,0.11)"
            : "rgba(255,255,255,0.34)",
        }}
      />
      <View
        style={{
          position: "absolute",
          right: -100,
          top: 170,
          width: 260,
          height: 260,
          borderRadius: 130,
          backgroundColor: abyss
            ? "rgba(242,178,195,0.06)"
            : "rgba(124,207,229,0.085)",
        }}
      />
      {!abyss ? (
        <Text
          style={{
            position: "absolute",
            top: "42%",
            left: -34,
            fontSize: 112,
            lineHeight: 118,
            fontWeight: "900",
            letterSpacing: 12,
            color: "rgba(83,162,190,0.035)",
            transform: [{ rotate: "-18deg" }],
          }}
        >
          LUMIO
        </Text>
      ) : null}
      <Bubble x={-16} y={34} size={330} abyss={abyss} />
      <Bubble x={50} y={62} size={230} abyss={abyss} />
      <Bubble x={72} y={11} size={76} abyss={abyss} />
      <Bubble x={12} y={18} size={34} abyss={abyss} />
      <Glint x={12} y={8} />
      <Glint x={44} y={5} s={4} />
      <Glint x={84} y={12} s={6} />
      <Glint x={68} y={27} s={4} />
    </View>
  );
}
