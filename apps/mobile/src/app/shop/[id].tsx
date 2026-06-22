import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { api } from "@/lib/api";
import { useAuthGuard } from "@/lib/auth-guard";
import { shadow, useTokens } from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

const TABS = ["全部", "扭蛋", "直购"];
const MASONRY_H = [210, 260, 240, 196, 224, 204];

function ShopPoolCard({ pool, h, onPress }: { pool: GachaPool; h: number; onPress: () => void }) {
  const t = useTokens();
  return (
    <Pressable onPress={onPress} style={[{ borderRadius: 20, overflow: "hidden", backgroundColor: t.surface }, shadow(t, "sm")]}>
      <View style={{ height: h }}>
        <Image source={{ uri: pool.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
        <View style={{ position: "absolute", top: 8, right: 8, backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9 }}>
          <Text style={{ fontSize: 9, fontWeight: "800", color: t.gold }}>概率公开</Text>
        </View>
      </View>
      <View style={{ padding: 12, gap: 7 }}>
        <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }} numberOfLines={1}>
          {pool.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600" }}>已售 {fmtCount(pool.soldCount)}</Text>
          <Text style={{ fontSize: 13, color: t.aqua, fontWeight: "800" }}>
            {pool.unitPrice.amount}💎<Text style={{ fontSize: 10, color: t.fgMuted, fontWeight: "600" }}>/抽</Text>
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function ShopScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState(0);

  const { data: creators = [] } = useQuery({ queryKey: ["creators"], queryFn: api.getCreators });
  const { data: pools = [] } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });

  const creator = creators.find((c) => c.id === id);
  const self = creator?.model === "direct_signed";
  const myPools = pools.filter((p) => p.creatorId === id);
  const sales = myPools.reduce((s, p) => s + p.soldCount, 0);
  const rank =
    [...creators].sort((a, b) => b.followerCount - a.followerCount).findIndex((c) => c.id === id) + 1;

  const goPool = (pid: string) => router.push(`/pool/${pid}` as Href);

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      {/* banner */}
      <View style={{ height: 188, backgroundColor: t.violet, overflow: "hidden" }}>
        <View style={{ position: "absolute", width: 170, height: 170, borderRadius: 85, backgroundColor: "rgba(255,255,255,0.22)", top: -40, right: -30 }} />
        <View style={{ position: "absolute", width: 120, height: 120, borderRadius: 60, backgroundColor: "rgba(217,154,46,0.18)", bottom: -20, left: 20 }} />
        <SafeAreaView edges={["top"]}>
          <View style={{ paddingHorizontal: 20, paddingTop: 6 }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/mall"))}
              hitSlop={8}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center" }}
            >
              <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
            </Pressable>
          </View>
        </SafeAreaView>
      </View>

      {/* 店铺头 */}
      <View style={{ paddingHorizontal: 20, marginTop: -44 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 14 }}>
          <View style={{ width: 82, height: 82, borderRadius: 41, backgroundColor: t.warm, borderWidth: 4, borderColor: t.bg, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 30 }}>{creator?.shopName.charAt(0) ?? "店"}</Text>
          </View>
          <Pressable
            onPress={() => guard({ run: () => { /* TODO: 关注 */ } })}
            style={[{ marginLeft: "auto", marginBottom: 4, height: 38, paddingHorizontal: 22, borderRadius: 20, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>+ 关注</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
          <Text style={{ fontWeight: "800", fontSize: 22, color: t.fg }}>{creator?.shopName ?? "店铺"}</Text>
          <View style={{ backgroundColor: self ? t.gold : t.warm, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 9 }}>
            <Text style={{ fontSize: 11, fontWeight: "800", color: "#fff" }}>{self ? "自营" : "入驻"}</Text>
          </View>
        </View>

        {/* 数据 */}
        <View style={{ flexDirection: "row", gap: 26, marginTop: 14 }}>
          {([
            [`#${rank || "—"}`, "人气排行"],
            [fmtCount(creator?.followerCount ?? 0), "粉丝"],
            [fmtCount(sales), "销量"],
          ] as const).map(([v, label]) => (
            <View key={label} style={{ flexDirection: "row", alignItems: "baseline" }}>
              <Text style={{ fontWeight: "800", fontSize: 17, color: t.fg }}>{v}</Text>
              <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginLeft: 4 }}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* tabs */}
      <View style={{ flexDirection: "row", gap: 24, paddingHorizontal: 22, paddingTop: 18, marginTop: 16, borderBottomWidth: 1, borderBottomColor: t.border }}>
        {TABS.map((label, i) => {
          const on = i === tab;
          return (
            <Pressable key={label} onPress={() => setTab(i)} style={{ paddingBottom: 10, borderBottomWidth: 3, borderBottomColor: on ? t.aqua : "transparent" }}>
              <Text style={{ fontWeight: on ? "800" : "700", fontSize: 15, color: on ? t.aqua : t.fgMuted }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* 店内奖池 masonry */}
      {tab === 2 ? (
        <View style={{ padding: 40, alignItems: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: t.fgMuted }}>直购作品即将上线</Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", paddingHorizontal: 14, paddingTop: 14, gap: 10 }}>
          {[0, 1].map((col) => (
            <View key={col} style={{ flex: 1, gap: 10 }}>
              {myPools
                .filter((_, i) => i % 2 === col)
                .map((p, i) => (
                  <ShopPoolCard key={p.id} pool={p} h={MASONRY_H[(i * 2 + col) % MASONRY_H.length]} onPress={() => goPool(p.id)} />
                ))}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
