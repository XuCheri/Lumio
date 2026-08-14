import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SceneBackground } from "@/components/scene-bg";
import { useTokens } from "@/theme/tokens";

/** 画廊式滚动屏：统一铺冰雾背景，内容在 Web 居中限宽。 */
export function Screen({
  children,
  scene,
  horizontalPadding = 20,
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
        <SafeAreaView edges={["top"]} className="w-full items-center">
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
      <Text className="text-[17px] font-black text-fg">{title}</Text>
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
    <View
      className={`bg-white/40 ${className}`}
      style={{
        borderRadius: 28,
        borderWidth: 0,
      }}
    >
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
