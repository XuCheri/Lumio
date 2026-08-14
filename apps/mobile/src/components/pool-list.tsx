import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

/** 收藏袋 / 浏览记录共用：按 id 列表展示奖池行。 */
export function PoolListScreen({
  title,
  ids,
  emptyText,
}: {
  title: string;
  ids: string[];
  emptyText: string;
}) {
  const t = useTokens();
  const router = useRouter();
  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });
  const { data: daily } = useQuery({
    queryKey: ["dailyFree"],
    queryFn: api.getDailyFreePool,
  });
  const map = new Map<string, GachaPool>(
    [...(daily ? [daily] : []), ...pools].map((p) => [p.id, p]),
  );
  const list = ids.map((id) => map.get(id)).filter((p): p is GachaPool => !!p);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              height: 58,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Pressable
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace("/(tabs)/profile")
              }
              hitSlop={8}
              style={{
                position: "absolute",
                left: 22,
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 19,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              {title}
            </Text>
          </View>

          {list.length === 0 ? (
            <View
              style={[
                {
                  padding: 42,
                  alignItems: "center",
                  gap: 12,
                  marginHorizontal: 22,
                  marginTop: 32,
                  borderRadius: 23,
                  backgroundColor: "rgba(255,255,255,0.24)",
                },
                softCardEdge(23),
              ]}
            >
              <Text style={{ fontSize: 34 }}>🗂️</Text>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: t.fgMuted,
                  textAlign: "center",
                }}
              >
                {emptyText}
              </Text>
              <Pressable
                onPress={() => router.replace("/(tabs)/mall")}
                style={{
                  marginTop: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text
                  style={{ color: t.aqua, fontWeight: "800", fontSize: 14 }}
                >
                  去扭蛋商城
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 22, paddingTop: 6, gap: 12 }}>
              {list.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => router.push(`/pool/${p.id}` as Href)}
                  style={[
                    {
                      height: 156,
                      borderRadius: 20,
                      overflow: "hidden",
                      backgroundColor: t.surfaceMuted,
                    },
                    imageCardEdge(20),
                  ]}
                >
                  <Image
                    source={p.coverUrl}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                    transition={140}
                  />
                  <LinearGradient
                    colors={imageTitleWashColors}
                    locations={[0.58, 0.82, 1]}
                    style={{
                      position: "absolute",
                      inset: 0,
                      justifyContent: "flex-end",
                      padding: 15,
                    }}
                  >
                    <WhiteEdgeWash radius={20} />
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "flex-end",
                        gap: 10,
                      }}
                    >
                      <View
                        style={{
                          ...imageTextBubble,
                          maxWidth: "70%",
                        }}
                      >
                        <Text
                          style={{
                            fontWeight: "900",
                            fontSize: 17,
                            fontFamily: displayFont,
                            color: imageTitleInk,
                          }}
                          numberOfLines={1}
                        >
                          {p.title}
                        </Text>
                        <Text
                          style={{
                            fontSize: 11.5,
                            color: imageTitleMuted,
                            fontWeight: "700",
                          }}
                          numberOfLines={1}
                        >
                          {p.shopName}
                        </Text>
                      </View>
                      <Text
                        style={{
                          ...imageTextBubbleCompact,
                          fontSize: 12,
                          color: imageTitleInk,
                          fontWeight: "900",
                        }}
                      >
                        {p.unitPrice.amount === 0
                          ? "会员免费"
                          : `${p.unitPrice.amount}💎/抽`}
                      </Text>
                    </View>
                  </LinearGradient>
                </Pressable>
              ))}
            </View>
          )}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
