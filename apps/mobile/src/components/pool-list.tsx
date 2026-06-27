import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { api } from "@/lib/api";
import { shadow, useTokens } from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

/** 收藏袋 / 浏览记录共用：按 id 列表展示奖池行。 */
export function PoolListScreen({ title, ids, emptyText }: { title: string; ids: string[]; emptyText: string }) {
  const t = useTokens();
  const router = useRouter();
  const { data: pools = [] } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const { data: daily } = useQuery({ queryKey: ["dailyFree"], queryFn: api.getDailyFreePool });
  const map = new Map<string, GachaPool>([...(daily ? [daily] : []), ...pools].map((p) => [p.id, p]));
  const list = ids.map((id) => map.get(id)).filter((p): p is GachaPool => !!p);

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))}
              hitSlop={8}
              style={[{ position: "absolute", left: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>{title}</Text>
          </View>

          {list.length === 0 ? (
            <View style={{ padding: 48, alignItems: "center", gap: 10, marginTop: 40 }}>
              <Text style={{ fontSize: 34 }}>🗂️</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted, textAlign: "center" }}>{emptyText}</Text>
              <Pressable onPress={() => router.replace("/(tabs)/mall")} style={{ marginTop: 6, height: 42, paddingHorizontal: 22, borderRadius: 21, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>去扭蛋商城</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 18, paddingTop: 6, gap: 12 }}>
              {list.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => router.push(`/pool/${p.id}` as Href)}
                  style={[{ flexDirection: "row", borderRadius: 18, overflow: "hidden", backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }, shadow(t, "sm")]}
                >
                  <Image source={{ uri: p.coverUrl }} style={{ width: 96, height: 96 }} contentFit="cover" transition={140} />
                  <View style={{ flex: 1, padding: 12, justifyContent: "center", gap: 5 }}>
                    <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }} numberOfLines={1}>{p.title}</Text>
                    <Text style={{ fontSize: 11.5, color: t.fgMuted, fontWeight: "600" }} numberOfLines={1}>{p.shopName}</Text>
                    <Text style={{ fontSize: 13, color: t.aqua, fontWeight: "800" }}>
                      {p.unitPrice.amount === 0 ? "会员免费" : `${p.unitPrice.amount}💎/抽`}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
