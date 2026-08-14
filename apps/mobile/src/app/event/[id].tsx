import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, Info } from "lucide-react-native";

import { PoolCard } from "@/components/pool-card";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { eventById } from "@/lib/events";
import {
  displayFont,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

/** 活动主会场：以一张活动主图承载标题，奖池保持统一画幅。 */
export default function EventScreen() {
  const t = useTokens();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = eventById(id);
  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });

  const eventPools = (event?.poolIds ?? [])
    .map((poolId) => pools.find((pool) => pool.id === poolId))
    .filter((pool): pool is GachaPool => Boolean(pool));
  const hero = eventPools[0]?.coverUrl;

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 44 }}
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
                  router.canGoBack() ? router.back() : router.replace("/(tabs)")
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
                LUMIO EVENT
              </Text>
            </View>

            <View
              style={{
                height: 286,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
                ...softCardEdge(24),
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
                  padding: 22,
                }}
              >
                <WhiteEdgeWash radius={24} />
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <Text
                    style={{
                      color: imageTitleInk,
                      fontSize: 10.5,
                      fontWeight: "900",
                      letterSpacing: 1.2,
                    }}
                  >
                    {event?.tag ?? "活动"}
                  </Text>
                  <Text style={{ color: imageTitleMuted }}>·</Text>
                  <CalendarDays
                    size={12}
                    color={imageTitleMuted}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: "800",
                      color: imageTitleMuted,
                    }}
                  >
                    {event?.period}
                  </Text>
                </View>
                <Text
                  style={{
                    fontWeight: "900",
                    fontSize: 27,
                    fontFamily: displayFont,
                    color: imageTitleInk,
                    marginTop: 10,
                  }}
                >
                  {event?.title ?? "活动会场"}
                </Text>
                <Text
                  style={{
                    fontSize: 13,
                    color: imageTitleMuted,
                    fontWeight: "700",
                    marginTop: 5,
                    lineHeight: 19,
                  }}
                >
                  {event?.subtitle}
                </Text>
              </LinearGradient>
            </View>

            <View
              style={{
                marginTop: 14,
                paddingHorizontal: 16,
                paddingVertical: 15,
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 11,
                backgroundColor: "rgba(247,251,253,0.48)",
                ...softCardEdge(18),
              }}
            >
              <Info size={16} color={t.aqua} strokeWidth={2.2} />
              <Text
                style={{
                  flex: 1,
                  fontSize: 12.5,
                  color: t.fgMuted,
                  fontWeight: "600",
                  lineHeight: 20,
                }}
              >
                {event?.desc ?? "活动不存在或已结束。"}
              </Text>
            </View>

            <View style={{ paddingTop: 20 }}>
              {eventPools.length === 0 ? (
                <View
                  style={{
                    padding: 44,
                    alignItems: "center",
                    backgroundColor: "rgba(247,251,253,0.42)",
                    ...softCardEdge(21),
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "800",
                      color: t.fgMuted,
                    }}
                  >
                    会场内容准备中，敬请期待～
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 14 }}>
                  {eventPools.map((pool, index) => (
                    <View
                      key={pool.id}
                      style={{
                        overflow: "hidden",
                        ...softCardEdge(20),
                      }}
                    >
                      {index === 0 ? (
                        <Text
                          style={{
                            position: "absolute",
                            zIndex: 2,
                            top: 16,
                            right: 16,
                            color: "rgba(255,255,255,0.82)",
                            fontSize: 10,
                            fontWeight: "900",
                            letterSpacing: 1.2,
                          }}
                        >
                          会场限定 · {eventPools.length}
                        </Text>
                      ) : null}
                      <PoolCard pool={pool} />
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
