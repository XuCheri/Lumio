import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { api } from "@/lib/api";
import { useTokens } from "@/theme/tokens";

const img = (s: string) => `https://picsum.photos/seed/lumio-rk-${s}/160/160`;
function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

type Entry = { name: string; stat: string; self?: boolean; cover: string };
type TabKey = "shop" | "gacha" | "direct" | "watermark";
const TABS: { key: TabKey; label: string }[] = [
  { key: "shop", label: "商家榜" },
  { key: "gacha", label: "扭蛋销量榜" },
  { key: "direct", label: "直购销量榜" },
  { key: "watermark", label: "水印榜" },
];

const SHOP: Entry[] = [
  { name: "黑潮", stat: "128.4w 销量", self: true, cover: img("s-heichao") },
  { name: "青屿社", stat: "36.1w 销量", cover: img("s-qingyu") },
  { name: "软糖屋", stat: "21.7w 销量", cover: img("s-ruantang") },
  { name: "夜航灯", stat: "18.9w 销量 · 粉丝 1.2w", cover: img("s-yehang") },
  { name: "蝶梦阁", stat: "15.3w 销量 · 粉丝 9.8k", cover: img("s-diemeng") },
  { name: "浮光工作室", stat: "12.1w 销量 · 粉丝 8.1k", self: true, cover: img("s-fuguang") },
  { name: "潮汐研究所", stat: "9.7w 销量 · 粉丝 6.4k", cover: img("s-chaoxi") },
  { name: "软绵糖铺", stat: "7.2w 销量 · 粉丝 5.0k", cover: img("s-ruanmian") },
];
const DIRECT: Entry[] = [
  { name: "月下双生·情侣套", stat: "已售 3.2w", self: true, cover: img("d-couple") },
  { name: "白夜蝶语 PSD", stat: "已售 2.6w", cover: img("d-butterfly") },
  { name: "潮光花影壁纸", stat: "已售 1.9w", cover: img("d-tide") },
  { name: "静海秘语头像", stat: "已售 1.4w", self: true, cover: img("d-sea") },
  { name: "薄荷玻璃头像", stat: "已售 1.1w", cover: img("d-mint") },
  { name: "星砂蝴蝶 Live2D", stat: "已售 8.7k", cover: img("d-live2d") },
];
const WATERMARK: Entry[] = [
  { name: "潮汐物语·悟空杨戬", stat: "出图 5.4w", self: true, cover: img("w-tide") },
  { name: "星海誓约", stat: "出图 4.1w", cover: img("w-starsea") },
  { name: "软糖恋人·双子", stat: "出图 3.3w", cover: img("w-candy") },
  { name: "月海信笺", stat: "出图 2.8w", cover: img("w-moon") },
  { name: "蝶梦星砂", stat: "出图 2.1w", cover: img("w-butterfly") },
  { name: "薄荷气泡夏", stat: "出图 1.6w", cover: img("w-mint") },
];

const PLACE = { 1: { bg: "#D99A2E", ring: "#F4C56B" }, 2: { bg: "#A9B6CC", ring: "#A9B6CC" }, 3: { bg: "#C9805A", ring: "#C9805A" } } as const;

function PodiumCol({ e, place }: { e: Entry; place: 1 | 2 | 3 }) {
  const t = useTokens();
  const size = place === 1 ? 80 : place === 2 ? 66 : 62;
  const pedH = place === 1 ? 78 : place === 2 ? 56 : 44;
  const p = PLACE[place];
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      {place === 1 ? <Text style={{ fontSize: 18, marginBottom: 2 }}>👑</Text> : null}
      <View>
        <Image
          source={{ uri: e.cover }}
          style={[
            { width: size, height: size, borderRadius: size / 2, borderWidth: place === 1 ? 3.5 : 3, borderColor: p.ring },
            place === 1 && ({ boxShadow: "0 0 18px rgba(217,154,46,0.6)" } as any),
          ]}
          contentFit="cover"
        />
        <View style={{ position: "absolute", bottom: -7, left: "50%", marginLeft: -13, width: 26, height: 26, borderRadius: 13, backgroundColor: p.bg, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{place}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 14 }}>
        <Text style={{ fontWeight: "800", fontSize: place === 1 ? 14 : 13, color: t.fg }} numberOfLines={1}>
          {e.name}
        </Text>
        {e.self ? (
          <View style={{ backgroundColor: t.gold, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 }}>
            <Text style={{ fontSize: 8, fontWeight: "800", color: "#fff" }}>自营</Text>
          </View>
        ) : null}
      </View>
      <Text style={{ fontSize: 11, color: place === 1 ? t.gold : t.fgMuted, fontWeight: place === 1 ? "800" : "700", marginTop: 2 }}>{e.stat}</Text>
      <View style={{ width: "100%", height: pedH, marginTop: 8, borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: place === 1 ? "#F4C56B" : place === 2 ? "#C5CFE0" : "#E0BBA8" }} />
    </View>
  );
}

export default function RankingScreen() {
  const t = useTokens();
  const router = useRouter();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabKey>(
    TABS.some((x) => x.key === tabParam) ? (tabParam as TabKey) : "shop",
  );

  const { data: pools = [] } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const { data: creators = [] } = useQuery({ queryKey: ["creators"], queryFn: api.getCreators });

  const gachaList: Entry[] = [...pools]
    .sort((a, b) => b.soldCount - a.soldCount)
    .map((p) => ({
      name: p.title,
      stat: `已售 ${fmtCount(p.soldCount)}`,
      self: creators.find((c) => c.id === p.creatorId)?.model === "direct_signed",
      cover: p.coverUrl,
    }));

  const list = tab === "gacha" ? gachaList : tab === "direct" ? DIRECT : tab === "watermark" ? WATERMARK : SHOP;
  const top = list.slice(0, 3);
  const rest = list.slice(3);

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {/* header band */}
        <View style={{ backgroundColor: t.violet, paddingBottom: 18 }}>
          <SafeAreaView edges={["top"]}>
            <View style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
              <Pressable
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/mall"))}
                hitSlop={8}
                style={{ position: "absolute", left: 18, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center" }}
              >
                <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
              </Pressable>
              <Text style={{ fontWeight: "800", fontSize: 18, color: "#fff" }}>排行榜</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 18, paddingTop: 14 }}>
              {TABS.map((tb) => {
                const on = tb.key === tab;
                return (
                  <Pressable
                    key={tb.key}
                    onPress={() => setTab(tb.key)}
                    style={{ height: 34, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: on ? "#fff" : "rgba(255,255,255,0.25)" }}
                  >
                    <Text style={{ fontWeight: on ? "800" : "700", fontSize: 13, color: on ? t.aqua : "#fff" }}>{tb.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </SafeAreaView>
        </View>

        {/* 领奖台 */}
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 10, paddingHorizontal: 18, paddingTop: 22 }}>
          {top[1] ? <PodiumCol e={top[1]} place={2} /> : <View style={{ flex: 1 }} />}
          {top[0] ? <PodiumCol e={top[0]} place={1} /> : <View style={{ flex: 1 }} />}
          {top[2] ? <PodiumCol e={top[2]} place={3} /> : <View style={{ flex: 1 }} />}
        </View>

        {/* 列表 4+ */}
        <View style={{ backgroundColor: t.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -4, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 20 }}>
          {rest.map((e, i) => (
            <View key={`${e.name}-${i}`}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
                <Text style={{ width: 22, textAlign: "center", fontWeight: "800", fontSize: 15, color: t.fgMuted }}>{i + 4}</Text>
                <Image source={{ uri: e.cover }} style={{ width: 46, height: 46, borderRadius: 23 }} contentFit="cover" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }} numberOfLines={1}>
                      {e.name}
                    </Text>
                    {e.self ? (
                      <View style={{ backgroundColor: t.gold, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 }}>
                        <Text style={{ fontSize: 8, fontWeight: "800", color: "#fff" }}>自营</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginTop: 2 }}>{e.stat}</Text>
                </View>
                <Pressable style={{ height: 30, paddingHorizontal: 15, borderRadius: 16, backgroundColor: t.aqua + "14", alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: t.aqua, fontWeight: "800", fontSize: 12 }}>关注</Text>
                </Pressable>
              </View>
              {i < rest.length - 1 ? <View style={{ height: 1, backgroundColor: t.border + "66", marginLeft: 80 }} /> : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
