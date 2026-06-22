import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { useTokens } from "@/theme/tokens";
import { api } from "@/lib/api";

/**
 * 扭蛋池详情（占位版 · PR1）。
 * 完整的扭蛋机 hero + 概率画廊 + 抽法栏在 PR2 接入。
 */
export default function PoolDetailScreen() {
  const t = useTokens();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: pool } = useQuery({ queryKey: ["pool", id], queryFn: () => api.getPool(String(id)) });

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <SafeAreaView edges={["top"]}>
        <View style={{ paddingHorizontal: 18, paddingTop: 6 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/mall"))} hitSlop={8}>
            <ChevronLeft size={26} color={t.fg} strokeWidth={2.2} />
          </Pressable>
        </View>

        {pool ? (
          <View style={{ paddingHorizontal: 18, paddingTop: 12, gap: 14 }}>
            <View style={{ height: 220, borderRadius: 24, overflow: "hidden" }}>
              <Image source={{ uri: pool.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={180} />
            </View>
            <Text style={{ fontWeight: "800", fontSize: 24, color: t.fg }}>{pool.title}</Text>
            <Text style={{ fontSize: 13, fontWeight: "600", color: t.fgMuted }}>
              {pool.shopName} · 收集 {pool.collectedCount}/{pool.collectionTotal} · 已售 {pool.soldCount}
            </Text>
            <View style={{ backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border, borderRadius: 18, padding: 16 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted, lineHeight: 20 }}>
                ✨ 扭蛋机、概率公示与抽卡正在建设中，即将上线。
              </Text>
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </ScrollView>
  );
}
