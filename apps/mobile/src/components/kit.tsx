import type { ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, Text, useColorScheme, View, type StyleProp, type ViewStyle } from "react-native";

import { gradients, shadow, useTokens } from "@/theme/tokens";

/**
 * 「潮汐少女」组件库。全站在插画背景上用这些原件,保证一致(成体系)。
 * - GlassCard:毛玻璃卡(半透明白/暗,浮在插画背景上)
 * - GradientButton:光泽渐变按钮(sweet 主/gold 会员/aqua 信息)
 */

export function GlassCard({
  children,
  style,
  elevated = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  elevated?: boolean;
}) {
  const t = useTokens();
  const dark = useColorScheme() === "dark";
  return (
    <View
      style={[
        {
          borderRadius: 20,
          borderWidth: 1.5,
          borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.85)",
          backgroundColor: dark ? "rgba(70,58,96,0.62)" : "rgba(255,255,255,0.72)",
          overflow: "hidden",
        },
        elevated ? shadow(t, "sm") : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

type Tone = "sweet" | "gold" | "aqua";

export function GradientButton({
  label,
  onPress,
  tone = "sweet",
  height = 46,
  style,
}: {
  label: string;
  onPress?: () => void;
  tone?: Tone;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = tone === "gold" ? gradients.gold : tone === "aqua" ? gradients.tide : gradients.sweet;
  const fg = tone === "gold" ? "#6b4a10" : "#fff";
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: tone === "gold" ? 0 : 1, y: 1 }} style={[{ borderRadius: 16 }, style]}>
      <Pressable
        onPress={onPress}
        style={{ height, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}
        android_ripple={{ color: "rgba(255,255,255,0.25)" }}
      >
        <Text style={{ color: fg, fontWeight: "900", fontSize: 15 }}>{label}</Text>
      </Pressable>
    </LinearGradient>
  );
}
