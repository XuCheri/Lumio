import type { PropsWithChildren } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { SceneBackground } from "@/components/scene-bg";
import { useTokens } from "@/theme/tokens";

export function ReviewAction({
  label,
  onPress,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const t = useTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={{
        padding: 13,
        borderRadius: 14,
        backgroundColor: t.surfaceMuted,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: t.fg, fontWeight: "700", textAlign: "center" }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function ReviewLayout({
  title,
  children,
}: PropsWithChildren<{ title: string }>) {
  const t = useTokens(),
    router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <View
          style={{
            padding: 20,
            flexDirection: "row",
            gap: 14,
            alignItems: "center",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回水印坊"
            onPress={() => router.replace("/watermark")}
            hitSlop={10}
          >
            <ChevronLeft color={t.fg} />
          </Pressable>
          <Text
            accessibilityRole="header"
            style={{ color: t.fg, fontSize: 21, fontWeight: "800" }}
          >
            {title}
          </Text>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 22, paddingBottom: 50, gap: 16 }}
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
