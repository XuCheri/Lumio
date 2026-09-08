import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuthGuard } from "@/lib/auth-guard";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTextOnLightMuted,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

const INK = "#091116";

function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

const TABS = ["全部", "扭蛋"];

function ShopPoolCard({
  pool,
  onPress,
}: {
  pool: GachaPool;
  onPress: () => void;
}) {
  const t = useTokens();
  return (
    <Pressable
      onPress={onPress}
      style={{
        height: 236,
        overflow: "hidden",
        backgroundColor: t.surfaceMuted,
        ...imageCardEdge(20),
      }}
    >
      <Image
        source={pool.coverUrl}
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
          padding: 13,
        }}
      >
        <WhiteEdgeWash radius={20} />
        <View
          style={{
            alignSelf: "flex-start",
            maxWidth: "100%",
            ...imageTextBubbleCompact,
          }}
        >
          <Text
            style={{
              fontWeight: "900",
              fontSize: 15,
              fontFamily: displayFont,
              color: imageTitleInk,
            }}
            numberOfLines={1}
          >
            {pool.title}
          </Text>
        </View>
      </LinearGradient>
      <Text
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          fontSize: 9,
          fontWeight: "900",
          color: imageTextOnLightMuted,
          letterSpacing: 0.8,
        }}
      >
        概率公开
      </Text>
    </Pressable>
  );
}

export default function ShopScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState(0);

  const { data: creators = [] } = useQuery({
    queryKey: ["creators"],
    queryFn: api.getCreators,
  });
  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });

  const creator = creators.find((item) => item.id === id);
  const merchant = pools.find((pool) => pool.merchant?.id === id)?.merchant;
  const shopName = merchant?.displayName ?? creator?.shopName ?? "店铺";
  const self = merchant
    ? merchant.kind === "self_operated"
    : creator?.model === "direct_signed";
  const myPools = pools.filter(
    (pool) => (pool.merchant?.id ?? pool.creatorId) === id,
  );
  const sales = myPools.reduce((sum, pool) => sum + pool.soldCount, 0);
  const rank =
    [...creators]
      .sort((a, b) => b.followerCount - a.followerCount)
      .findIndex((item) => item.id === id) + 1;
  const hero = myPools[0]?.coverUrl;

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
                flexDirection: "row",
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
                LUMIO SHOP
              </Text>
            </View>

            <View
              style={{
                height: 300,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
                ...imageCardEdge(24),
              }}
            >
              {hero ? (
                <Image
                  source={hero}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                  transition={180}
                />
              ) : null}
              <LinearGradient
                colors={imageTitleWashColors}
                locations={[0.56, 0.8, 1]}
                style={{
                  position: "absolute",
                  inset: 0,
                  justifyContent: "flex-end",
                  padding: 20,
                }}
              >
                <WhiteEdgeWash radius={24} />
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  {creator?.avatarUrl ? (
                    <Image
                      source={{ uri: creator.avatarUrl }}
                      style={{ width: 58, height: 58, borderRadius: 29 }}
                      contentFit="cover"
                    />
                  ) : (
                    <View
                      style={{
                        width: 58,
                        height: 58,
                        borderRadius: 29,
                        backgroundColor: "rgba(255,255,255,0.76)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{ color: t.fg, fontWeight: "900", fontSize: 22 }}
                      >
                        {shopName.charAt(0)}
                      </Text>
                    </View>
                  )}
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <View
                      style={{
                        alignSelf: "flex-start",
                        maxWidth: "100%",
                        ...imageTextBubble,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 7,
                        }}
                      >
                        <Text
                          style={{
                            fontWeight: "900",
                            fontSize: 23,
                            fontFamily: displayFont,
                            color: imageTitleInk,
                            flexShrink: 1,
                          }}
                          numberOfLines={1}
                        >
                          {shopName}
                        </Text>
                        <Text
                          style={{
                            fontSize: 9.5,
                            color: imageTitleMuted,
                            fontWeight: "900",
                          }}
                        >
                          {self ? "自营" : "入驻"}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 10.5,
                          color: imageTitleMuted,
                          fontWeight: "700",
                          marginTop: 4,
                        }}
                      >
                        {merchant
                          ? `已售 ${fmtCount(sales)}`
                          : `#${rank || "—"} 人气 · ${fmtCount(creator?.followerCount ?? 0)} 粉丝 · ${fmtCount(sales)} 销量`}
                        {merchant
                          ? ` · 参与画师：${[...new Map(myPools.flatMap((p) => p.artists ?? []).map((a) => [a.id, a])).values()].map((a) => a.displayName).join("、") || "署名待补录"}`
                          : ""}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() =>
                      guard({
                        run: () => {
                          /* TODO: 关注 */
                        },
                      })
                    }
                    style={{
                      paddingHorizontal: 13,
                      paddingVertical: 8,
                      borderRadius: 16,
                      backgroundColor: "rgba(5,15,20,0.62)",
                    }}
                  >
                    <Text
                      style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}
                    >
                      + 关注
                    </Text>
                  </Pressable>
                </View>
              </LinearGradient>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 24,
                marginTop: 18,
                paddingHorizontal: 4,
              }}
            >
              {TABS.map((label, index) => {
                const active = index === tab;
                return (
                  <Pressable
                    key={label}
                    onPress={() => setTab(index)}
                    style={{ paddingVertical: 7 }}
                  >
                    <Text
                      style={{
                        fontWeight: "900",
                        fontSize: 14,
                        color: active ? INK : t.fgMuted,
                      }}
                    >
                      {label}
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
              <Text
                style={{
                  marginLeft: "auto",
                  color: t.fgMuted,
                  fontSize: 10.5,
                  fontWeight: "700",
                }}
              >
                {myPools.length} 件作品
              </Text>
            </View>

            {myPools.length === 0 ? (
              <View
                style={{
                  marginTop: 12,
                  padding: 44,
                  alignItems: "center",
                  backgroundColor: "rgba(247,251,253,0.42)",
                  ...softCardEdge(21),
                }}
              >
                <Text
                  style={{ color: t.fgMuted, fontSize: 13, fontWeight: "800" }}
                >
                  店铺内容准备中
                </Text>
              </View>
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 12,
                  paddingTop: 10,
                }}
              >
                {myPools.map((pool) => (
                  <View key={pool.id} style={{ width: "48.2%", minWidth: 0 }}>
                    <ShopPoolCard
                      pool={pool}
                      onPress={() => router.push(`/pool/${pool.id}` as Href)}
                    />
                  </View>
                ))}
              </View>
            )}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
