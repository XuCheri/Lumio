import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { shadow, useTokens } from "@/theme/tokens";

/** 画廊式滚动屏：Web 居中限宽。scene 传入时铺插画背景(内容浮其上),否则用纯底色 bg。 */
export function Screen({ children, scene }: { children: ReactNode; scene?: "tide" | "abyss" }) {
  const body = (
    <ScrollView
      className={scene ? "flex-1" : "flex-1 bg-bg"}
      contentContainerClassName="items-center pb-32"
      showsVerticalScrollIndicator={false}
    >
      <SafeAreaView edges={["top"]} className="w-full items-center">
        <View className="w-full max-w-[760px] px-[18px] pt-3" style={{ gap: 16 }}>
          {children}
        </View>
      </SafeAreaView>
    </ScrollView>
  );
  if (!scene) return body;
  return (
    <View className="flex-1">
      <SceneBackground variant={scene} />
      {body}
    </View>
  );
}

export function ScreenHeader({
  kicker,
  title,
  right,
}: {
  kicker?: string;
  title: string;
  right?: ReactNode;
}) {
  return (
    <View className="flex-row items-end justify-between" style={{ gap: 16 }}>
      <View>
        {kicker ? (
          <Text className="text-[11px] font-extrabold tracking-widest text-aqua">{kicker}</Text>
        ) : null}
        <Text className="text-[28px] font-black leading-9 text-fg">{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: string }) {
  const t = useTokens();
  return (
    <View className="flex-row items-center justify-between" style={{ gap: 8 }}>
      <Text className="text-[19px] font-black text-fg">{title}</Text>
      {action ? (
        <Pressable className="flex-row items-center" style={{ gap: 2 }}>
          <Text className="text-[13px] font-bold text-aqua">{action}</Text>
          <ChevronRight color={t.aqua} size={14} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  const t = useTokens();
  return (
    <View
      className={`rounded-2xl border border-border bg-surface ${className}`}
      style={shadow(t)}
    >
      {children}
    </View>
  );
}

type PillTone = "neutral" | "aqua" | "warm" | "violet" | "gold" | "positive";

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: PillTone }) {
  const map: Record<PillTone, string> = {
    neutral: "bg-surface-muted text-fg-muted",
    aqua: "bg-aqua/15 text-aqua",
    warm: "bg-warm/15 text-warm",
    violet: "bg-violet/15 text-violet",
    gold: "bg-gold/20 text-gold",
    positive: "bg-positive/15 text-positive",
  };
  const [bg, fg] = map[tone].split(" ");
  return (
    <View className={`self-start rounded-lg px-2.5 py-1 ${bg}`}>
      <Text className={`text-[12px] font-extrabold ${fg}`}>{children}</Text>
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
  const bg = tone === "warm" ? "bg-warm" : tone === "aqua" ? "bg-aqua" : "bg-fg";
  const fg = tone === "fg" ? "text-bg" : "text-white";
  return (
    <Pressable
      onPress={onPress}
      className={`min-h-[46px] flex-row items-center justify-center rounded-2xl px-4 active:opacity-75 ${bg} ${className}`}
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
      className={`min-h-[46px] flex-row items-center justify-center rounded-2xl border border-border bg-surface px-4 active:opacity-75 ${className}`}
      style={{ gap: 8 }}
    >
      {icon}
      <Text className="text-[15px] font-extrabold text-fg">{label}</Text>
    </Pressable>
  );
}

export function IconButton({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const t = useTokens();
  return (
    <Pressable
      onPress={onPress}
      style={shadow(t, "sm")}
      className="h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-75"
    >
      {children}
    </Pressable>
  );
}
