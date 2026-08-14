import type { ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import {
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Ellipse, Path } from "react-native-svg";

import { gradients, softCardEdge, useTokens } from "@/theme/tokens";

/**
 * 「冰雾画廊」组件库。全站在冷雾背景上用这些原件，保证一致。
 * - GlassCard:毛玻璃卡(半透明白/暗,浮在插画背景上)
 * - GradientButton:光泽渐变按钮(sweet 主/gold 会员/aqua 信息)
 */

export function GlassCard({
  children,
  style,
  elevated = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  elevated?: boolean;
}) {
  const t = useTokens();
  return (
    <View
      style={[
        {
          borderRadius: 22,
          backgroundColor: t.glassBg,
          overflow: "hidden",
        },
        softCardEdge(22),
        elevated
          ? {
              shadowOpacity: 0.78,
              shadowRadius: 16,
            }
          : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** 空状态:露米水滴 + 文案。全站空态统一用它。 */
export function EmptyState({ title, sub }: { title: string; sub?: string }) {
  const t = useTokens();
  return (
    <View
      style={{
        alignItems: "center",
        paddingVertical: 44,
        paddingHorizontal: 24,
        gap: 10,
      }}
    >
      <Svg width={72} height={82} viewBox="0 0 118 130" aria-label="露米">
        <Path
          d="M59 14 C80 46 92 62 59 96 C26 62 38 46 59 14 Z"
          fill="#9EEFF2"
          stroke="#fff"
          strokeWidth={3}
        />
        <Path
          d="M49 60 h0"
          stroke="#3D2B57"
          strokeWidth={9}
          strokeLinecap="round"
        />
        <Path
          d="M70 60 h0"
          stroke="#3D2B57"
          strokeWidth={9}
          strokeLinecap="round"
        />
        <Ellipse cx={41} cy={68} rx={5} ry={3} fill="#FF9EC1" opacity={0.75} />
        <Ellipse cx={78} cy={68} rx={5} ry={3} fill="#FF9EC1" opacity={0.75} />
        <Path
          d="M54 67 q5 5 11 0"
          stroke="#3D2B57"
          strokeWidth={2.6}
          fill="none"
          strokeLinecap="round"
        />
      </Svg>
      <Text
        style={{
          fontSize: 13.5,
          fontWeight: "800",
          color: t.fg,
          textAlign: "center",
        }}
      >
        {title}
      </Text>
      {sub ? (
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: "600",
            color: t.soft,
            textAlign: "center",
          }}
        >
          {sub}
        </Text>
      ) : null}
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
  const colors =
    tone === "gold"
      ? gradients.gold
      : tone === "aqua"
        ? gradients.tide
        : gradients.sweet;
  const fg = tone === "gold" ? "#6b4a10" : "#fff";
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: tone === "gold" ? 0 : 1, y: 1 }}
      style={[{ borderRadius: 999 }, style]}
    >
      <Pressable
        onPress={onPress}
        style={{
          height,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 6,
        }}
        android_ripple={{ color: "rgba(255,255,255,0.25)" }}
      >
        <Text style={{ color: fg, fontWeight: "900", fontSize: 15 }}>
          {label}
        </Text>
      </Pressable>
    </LinearGradient>
  );
}
