import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Crown } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import {
  displayFont,
  imageCardEdge,
  imageTextBubbleCompact,
  imageTextOnLightMuted,
  imageTitleInk,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";

const INK = "#091116";

const img = (seed: string) =>
  `https://picsum.photos/seed/lumio-rk-${seed}/320/320`;

function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

type Entry = { name: string; stat: string; self?: boolean; cover: string };
type TabKey = "shop" | "gacha" | "watermark";

const TABS: { key: TabKey; label: string }[] = [
  { key: "shop", label: "商家榜" },
  { key: "gacha", label: "扭蛋销量榜" },
  { key: "watermark", label: "水印榜" },
];

const SHOP: Entry[] = [
  { name: "黑潮", stat: "128.4w 销量", self: true, cover: img("s-heichao") },
  { name: "青屿社", stat: "36.1w 销量", cover: img("s-qingyu") },
  { name: "软糖屋", stat: "21.7w 销量", cover: img("s-ruantang") },
  { name: "夜航灯", stat: "18.9w 销量 · 粉丝 1.2w", cover: img("s-yehang") },
  { name: "蝶梦阁", stat: "15.3w 销量 · 粉丝 9.8k", cover: img("s-diemeng") },
  {
    name: "浮光工作室",
    stat: "12.1w 销量 · 粉丝 8.1k",
    self: true,
    cover: img("s-fuguang"),
  },
  { name: "潮汐研究所", stat: "9.7w 销量 · 粉丝 6.4k", cover: img("s-chaoxi") },
  { name: "软绵糖铺", stat: "7.2w 销量 · 粉丝 5.0k", cover: img("s-ruanmian") },
];

const WATERMARK: Entry[] = [
  {
    name: "潮汐物语·悟空杨戬",
    stat: "出图 5.4w",
    self: true,
    cover: img("w-tide"),
  },
  { name: "星海誓约", stat: "出图 4.1w", cover: img("w-starsea") },
  { name: "软糖恋人·双子", stat: "出图 3.3w", cover: img("w-candy") },
  { name: "月海信笺", stat: "出图 2.8w", cover: img("w-moon") },
  { name: "蝶梦星砂", stat: "出图 2.1w", cover: img("w-butterfly") },
  { name: "薄荷气泡夏", stat: "出图 1.6w", cover: img("w-mint") },
];

function TopCard({ entry, place }: { entry: Entry; place: 1 | 2 | 3 }) {
  return (
    <View
      style={{
        flex: 1,
        height: 190,
        overflow: "hidden",
        backgroundColor: "rgba(247,251,253,0.48)",
        ...imageCardEdge(19),
      }}
    >
      <Image
        source={entry.cover}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={160}
      />
      <LinearGradient
        colors={imageTitleWashColors}
        locations={[0.56, 0.8, 1]}
        style={{
          position: "absolute",
          inset: 0,
          justifyContent: "flex-end",
          padding: 11,
        }}
      >
        <WhiteEdgeWash radius={19} />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 5,
          }}
        >
          {place === 1 ? (
            <Crown size={12} color="#F1CB6B" fill="#F1CB6B" strokeWidth={2} />
          ) : null}
          <Text
            style={{
              color: imageTextOnLightMuted,
              fontWeight: "900",
              fontSize: 10,
              marginLeft: place === 1 ? 4 : 0,
              letterSpacing: 0.8,
            }}
          >
            NO.{place}
          </Text>
        </View>
        <View
          style={[
            imageTextBubbleCompact,
            { alignSelf: "flex-start", maxWidth: "100%" },
          ]}
        >
          <Text
            style={{
              color: imageTitleInk,
              fontSize: 13,
              fontWeight: "900",
              fontFamily: displayFont,
            }}
            numberOfLines={1}
          >
            {entry.name}
          </Text>
        </View>
      </LinearGradient>
    </View>
  );
}

export default function RankingScreen() {
  const t = useTokens();
  const router = useRouter();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabKey>(
    TABS.some((item) => item.key === tabParam) ? (tabParam as TabKey) : "shop",
  );

  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });
  const { data: creators = [] } = useQuery({
    queryKey: ["creators"],
    queryFn: api.getCreators,
  });

  const gachaList: Entry[] = [...pools]
    .sort((a, b) => b.soldCount - a.soldCount)
    .map((pool) => ({
      name: pool.title,
      stat: `已售 ${fmtCount(pool.soldCount)}`,
      self: pool.merchant
        ? pool.merchant.kind === "self_operated"
        : creators.find((creator) => creator.id === pool.creatorId)?.model ===
          "direct_signed",
      cover: pool.coverUrl,
    }));

  const list =
    tab === "gacha" ? gachaList : tab === "watermark" ? WATERMARK : SHOP;
  const top = list.slice(0, 3);
  const topSlots = [
    { entry: top[1], place: 2 as const },
    { entry: top[0], place: 1 as const },
    { entry: top[2], place: 3 as const },
  ];
  const rest = list.slice(3);

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              width: "100%",
              maxWidth: 820,
              alignSelf: "center",
              paddingHorizontal: 22,
            }}
          >
            <View
              style={{
                height: 54,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Pressable
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace("/mall")
                }
                hitSlop={10}
                style={{
                  position: "absolute",
                  left: 0,
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: "rgba(247,251,253,0.84)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ChevronLeft size={21} color={t.fg} strokeWidth={2.4} />
              </Pressable>
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "900",
                  fontFamily: displayFont,
                  letterSpacing: 2.2,
                  color: t.aqua,
                }}
              >
                LUMIO RANKING
              </Text>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 22,
                paddingHorizontal: 4,
                paddingBottom: 12,
              }}
            >
              {TABS.map((item) => {
                const active = item.key === tab;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setTab(item.key)}
                    style={{ paddingVertical: 7 }}
                  >
                    <Text
                      style={{
                        fontWeight: "900",
                        fontSize: 13,
                        color: active ? INK : t.fgMuted,
                      }}
                    >
                      {item.label}
                    </Text>
                    {active ? (
                      <View
                        style={{
                          height: 3,
                          width: 18,
                          borderRadius: 2,
                          backgroundColor: t.aqua,
                          marginTop: 5,
                        }}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: "row", gap: 10 }}>
              {topSlots.map(({ entry, place }) =>
                entry ? (
                  <TopCard key={entry.name} entry={entry} place={place} />
                ) : (
                  <View key={place} style={{ flex: 1 }} />
                ),
              )}
            </View>

            <View
              style={{
                marginTop: 16,
                paddingHorizontal: 12,
                backgroundColor: "rgba(247,251,253,0.38)",
                ...softCardEdge(21),
              }}
            >
              {rest.map((entry, index) => (
                <View
                  key={entry.name}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 76,
                    borderBottomWidth: index < rest.length - 1 ? 0.5 : 0,
                    borderBottomColor: "rgba(111,159,176,0.18)",
                  }}
                >
                  <Text
                    style={{
                      width: 22,
                      textAlign: "center",
                      fontWeight: "900",
                      fontSize: 14,
                      color: t.fgMuted,
                    }}
                  >
                    {index + 4}
                  </Text>
                  <Image
                    source={entry.cover}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 13,
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.72)",
                    }}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Text
                        style={{ fontWeight: "900", fontSize: 14, color: t.fg }}
                        numberOfLines={1}
                      >
                        {entry.name}
                      </Text>
                      {entry.self ? (
                        <Text
                          style={{
                            fontSize: 9,
                            color: t.aqua,
                            fontWeight: "900",
                          }}
                        >
                          自营
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={{
                        fontSize: 11,
                        color: t.fgMuted,
                        fontWeight: "600",
                        marginTop: 3,
                      }}
                      numberOfLines={1}
                    >
                      {entry.stat}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
