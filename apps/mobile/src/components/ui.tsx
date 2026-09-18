import type { ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SceneBackground } from "@/components/scene-bg";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

/** 图片卡四边向内泛白；放在图片/暗渐变之后、文字之前。 */
export function WhiteEdgeWash({
  radius = 20,
  strength,
}: {
  radius?: number;
  strength?: number;
}) {
  const compact = radius <= 18;
  const resolvedStrength = strength ?? (compact ? 0.54 : 0.58);
  const white = `rgba(255,255,255,${resolvedStrength})`;
  const softWhite = `rgba(255,255,255,${resolvedStrength * 0.42})`;
  const clear = "rgba(255,255,255,0)";
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: radius,
          backgroundColor: compact
            ? "rgba(255,255,255,0.03)"
            : "rgba(255,255,255,0.04)",
        },
      ]}
    >
      <LinearGradient
        colors={[white, clear]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: compact ? 12 : 18,
        }}
      />
      <LinearGradient
        colors={[clear, white]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          bottom: 0,
          width: compact ? 12 : 18,
        }}
      />
      <LinearGradient
        colors={[white, clear]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: compact ? 9 : 16,
        }}
      />
      <LinearGradient
        colors={[clear, softWhite]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: compact ? 7 : 10,
        }}
      />
    </View>
  );
}

/** 参考手绘稿的组合底卡：用乳白底面把相关图片收拢为一个视觉组。 */
export function GalleryGroup({
  children,
  style,
  inset = 10,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  inset?: number;
}) {
  return (
    <View
      style={[
        softCardEdge(18),
        {
          padding: inset,
          backgroundColor: "rgba(255,255,255,0.8)",
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** 画廊式滚动屏：统一铺冰雾背景，内容在 Web 居中限宽。 */
export function Screen({
  children,
  scene,
  horizontalPadding = 22,
}: {
  children: ReactNode;
  scene?: "tide" | "abyss";
  horizontalPadding?: number;
}) {
  return (
    <View className="flex-1">
      <SceneBackground variant={scene ?? "tide"} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="items-center pb-32"
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView
          edges={["top"]}
          style={{ width: "100%", alignItems: "center" }}
        >
          <View
            className="w-full max-w-[760px] pt-5"
            style={{ gap: 22, paddingHorizontal: horizontalPadding }}
          >
            {children}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

export function ScreenHeader({
  kicker,
  title,
  right,
  titleTone = "fg",
}: {
  kicker?: string;
  title: string;
  right?: ReactNode;
  titleTone?: "fg" | "aqua";
}) {
  return (
    <View className="flex-row items-center justify-between" style={{ gap: 16 }}>
      <View>
        {kicker ? (
          <Text className="text-[11px] font-extrabold tracking-widest text-aqua">
            {kicker}
          </Text>
        ) : null}
        <Text
          className={`text-[27px] font-black leading-9 ${titleTone === "aqua" ? "text-aqua" : "text-fg"}`}
          style={{ fontFamily: displayFont }}
        >
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function SectionHeader({
  title,
  action,
}: {
  title: string;
  action?: string;
}) {
  const t = useTokens();
  return (
    <View
      className="flex-row items-center justify-between"
      style={{
        gap: 8,
        paddingBottom: 9,
        borderBottomWidth: 1,
        borderStyle: "dashed",
        borderColor: t.glassBorder,
      }}
    >
      <Text
        className="text-[17px] font-black text-fg"
        style={{ fontFamily: displayFont }}
      >
        {title}
      </Text>
      {action ? (
        <Pressable className="flex-row items-center">
          <Text className="text-[12px] font-bold text-fg-muted">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <View className={`bg-white/40 ${className}`} style={softCardEdge(20)}>
      {children}
    </View>
  );
}

type PillTone = "neutral" | "aqua" | "warm" | "violet" | "gold" | "positive";

export function Pill({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: PillTone;
}) {
  const map: Record<PillTone, string> = {
    neutral: "bg-white/20 text-fg-muted",
    aqua: "bg-white/20 text-aqua",
    warm: "bg-white/20 text-fg",
    violet: "bg-white/20 text-violet",
    gold: "bg-white/20 text-gold",
    positive: "bg-white/20 text-positive",
  };
  const [bg, fg] = map[tone].split(" ");
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${bg}`}>
      <Text className={`text-[11px] font-extrabold ${fg}`}>{children}</Text>
    </View>
  );
}

export function PrimaryButton({
  label,
  icon,
  onPress,
  tone = "fg",
  className = "",
}: {
  label: string;
  icon?: ReactNode;
  onPress?: () => void;
  tone?: "fg" | "warm" | "aqua";
  className?: string;
}) {
  const bg =
    tone === "warm" ? "bg-warm" : tone === "aqua" ? "bg-aqua" : "bg-ink";
  const fg = "text-white";
  return (
    <Pressable
      onPress={onPress}
      className={`min-h-[46px] flex-row items-center justify-center rounded-full px-5 active:opacity-75 ${bg} ${className}`}
      style={{ gap: 8 }}
    >
      {icon}
      <Text className={`text-[15px] font-extrabold ${fg}`}>{label}</Text>
    </Pressable>
  );
}

export function QuietButton({
  label,
  icon,
  onPress,
  className = "",
}: {
  label: string;
  icon?: ReactNode;
  onPress?: () => void;
  className?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`min-h-[44px] flex-row items-center justify-center rounded-full bg-white/20 px-4 active:opacity-75 ${className}`}
      style={{ gap: 8 }}
    >
      {icon}
      <Text className="text-[15px] font-extrabold text-fg">{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  children,
  onPress,
}: {
  children: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="h-10 w-10 items-center justify-center rounded-full bg-white/15 active:opacity-75"
    >
      {children}
    </Pressable>
  );
}
