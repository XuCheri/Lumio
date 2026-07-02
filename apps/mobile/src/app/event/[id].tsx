import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft } from "lucide-react-native";

import { PoolCard } from "@/components/pool-card";
import { api } from "@/lib/api";
import { eventById } from "@/lib/events";
import { shadow, useTokens } from "@/theme/tokens";

/** 活动主会场：banner + 活动说明 + 会场奖池（办活动时把奖池放进来）。 */
export default function EventScreen() {
  const t = useTokens();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = eventById(id);
  const { data: pools } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });

  const eventPools = (event?.poolIds ?? [])
    .map((pid) => (pools ?? []).find((p) => p.id === pid))
    .filter((p) => Boolean(p));

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* banner */}
        <View style={{ backgroundColor: t.violet, paddingBottom: 26, overflow: "hidden" }}>
          <View style={{ position: "absolute", width: 170, height: 170, borderRadius: 85, backgroundColor: "rgba(255,255,255,0.2)", top: -50, right: -30 }} />
          <View style={{ position: "absolute", width: 90, height: 90, borderRadius: 45, backgroundColor: "rgba(255,255,255,0.14)", bottom: -20, left: -16 }} />
          <SafeAreaView edges={["top"]}>
            <View style={{ height: 44, justifyContent: "center", paddingHorizontal: 14 }}>
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} hitSlop={8}>
                <ChevronLeft size={24} color="#fff" strokeWidth={2.4} />
              </Pressable>
            </View>
            <View style={{ paddingHorizontal: 18, paddingTop: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ backgroundColor: t.gold, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 2.5 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#fff" }}>{event?.tag ?? "活动"}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <CalendarDays size={13} color="rgba(255,255,255,0.9)" strokeWidth={2.2} />
                  <Text style={{ fontSize: 11.5, fontWeight: "700", color: "rgba(255,255,255,0.9)" }}>{event?.period}</Text>
                </View>
              </View>
              <Text style={{ fontWeight: "900", fontSize: 24, color: "#fff", marginTop: 10 }}>{event?.title ?? "活动会场"}</Text>
              <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.92)", fontWeight: "700", marginTop: 4 }}>{event?.subtitle}</Text>
            </View>
          </SafeAreaView>
        </View>

        {/* 活动说明 */}
        <View style={[{ marginHorizontal: 16, marginTop: -14, backgroundColor: t.surface, borderRadius: 18, padding: 16 }, shadow(t, "md")]}>
          <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }}>🎪 活动说明</Text>
          <Text style={{ fontSize: 12.5, color: t.fgMuted, fontWeight: "600", lineHeight: 20, marginTop: 8 }}>{event?.desc ?? "活动不存在或已结束。"}</Text>
        </View>

        {/* 会场奖池 */}
        <View style={{ paddingHorizontal: 16, paddingTop: 20 }}>
          <Text style={{ fontWeight: "900", fontSize: 18, color: t.fg, marginBottom: 12 }}>会场奖池</Text>
          {eventPools.length === 0 ? (
            <View style={{ padding: 40, alignItems: "center" }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>会场奖池准备中，敬请期待～</Text>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {eventPools.map((pool) => (pool ? <PoolCard key={pool.id} pool={pool} /> : null))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
