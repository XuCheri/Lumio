import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { shadow, useTokens } from "@/theme/tokens";

/** 购物车（占位 · 直购下单上线后接入）。 */
export default function CartScreen() {
  const t = useTokens();
  const router = useRouter();
  return (
    <View className="flex-1 bg-bg">
      <SafeAreaView edges={["top"]}>
        <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/mall"))}
            hitSlop={8}
            style={[{ position: "absolute", left: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
          >
            <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>购物车</Text>
        </View>
      </SafeAreaView>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 40 }}>
        <Text style={{ fontSize: 34 }}>🛒</Text>
        <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted, textAlign: "center" }}>
          购物车暂时是空的，直购下单功能开发中～
        </Text>
      </View>
    </View>
  );
}
