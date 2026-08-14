import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ChevronLeft, PenLine } from "lucide-react-native";

import { PostWaterfall } from "@/components/post-waterfall";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { useAuthGuard } from "@/lib/auth-guard";
import { useCommunity } from "@/store/community";
import {
  displayFont,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";

const INK = "#091116";

export default function TopicScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();
  const topic = useCommunity((s) => s.topics.find((item) => item.id === id));
  const allPosts = useCommunity((s) => s.posts);
  const [sort, setSort] = useState<"new" | "hot">("new");
  const filtered = allPosts.filter((post) =>
    id ? post.topics.includes(id) : false,
  );
  const posts =
    sort === "hot" ? [...filtered].sort((a, b) => b.likes - a.likes) : filtered;
  const uniformPosts = posts.map((post) => ({ ...post, h: 176 }));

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
                  router.canGoBack()
                    ? router.back()
                    : router.replace("/(tabs)/community")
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
                LUMIO TOPIC
              </Text>
            </View>

            <View
              style={{
                height: 250,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
                ...softCardEdge(24),
              }}
            >
              {topic?.cover ? (
                <Image
                  source={{ uri: topic.cover }}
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
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "900",
                    color: imageTitleMuted,
                    letterSpacing: 1.7,
                  }}
                >
                  COMMUNITY THEME
                </Text>
                <Text
                  style={{
                    fontWeight: "900",
                    fontSize: 27,
                    fontFamily: displayFont,
                    color: imageTitleInk,
                    marginTop: 7,
                  }}
                >
                  #{topic?.name ?? ""}
                </Text>
                <Text
                  style={{
                    fontSize: 12.5,
                    color: imageTitleMuted,
                    fontWeight: "600",
                    marginTop: 5,
                    lineHeight: 19,
                  }}
                  numberOfLines={2}
                >
                  {topic?.desc}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginTop: 13,
                    gap: 14,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      color: imageTitleMuted,
                      fontWeight: "800",
                    }}
                  >
                    {topic?.join ?? "0"} 参与
                  </Text>
                  <Text
                    style={{
                      fontSize: 11,
                      color: imageTitleMuted,
                      fontWeight: "800",
                    }}
                  >
                    {topic?.posts ?? "0"} 动态
                  </Text>
                  <Pressable
                    onPress={() => guard({ to: "/community/compose" as Href })}
                    style={{
                      marginLeft: "auto",
                      height: 34,
                      paddingHorizontal: 14,
                      borderRadius: 17,
                      backgroundColor: "rgba(5,15,20,0.68)",
                      alignItems: "center",
                      justifyContent: "center",
                      flexDirection: "row",
                      gap: 6,
                    }}
                  >
                    <PenLine size={13} color="#fff" strokeWidth={2.3} />
                    <Text
                      style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}
                    >
                      参与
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
              {(
                [
                  ["new", "最新"],
                  ["hot", "最热"],
                ] as const
              ).map(([key, label]) => {
                const active = sort === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setSort(key)}
                    style={{ paddingVertical: 7 }}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: "900",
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
                  fontSize: 10.5,
                  color: t.fgMuted,
                  fontWeight: "700",
                }}
              >
                {posts.length} 篇
              </Text>
            </View>

            <View style={{ paddingTop: 10 }}>
              {posts.length === 0 ? (
                <View
                  style={{
                    padding: 46,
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
                    该话题还没有动态，来发第一条吧～
                  </Text>
                </View>
              ) : (
                <PostWaterfall posts={uniformPosts} />
              )}
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
