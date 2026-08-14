import { useMemo, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Search, X } from "lucide-react-native";

import { EmptyState } from "@/components/kit";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { useCommunity } from "@/store/community";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTextOnLightInk,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";

const HOT_WORDS = [
  "潮光之盒",
  "隐藏款",
  "情侣头像",
  "古风",
  "闺蜜双子",
  "Live2D",
];

function ResultLabel({ label, count }: { label: string; count: number }) {
  const t = useTokens();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 4,
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          fontWeight: "900",
          fontSize: 12,
          fontFamily: displayFont,
          color: t.fg,
          letterSpacing: 1,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          marginLeft: "auto",
          fontSize: 10.5,
          fontWeight: "800",
          color: t.fgMuted,
        }}
      >
        {count} 个结果
      </Text>
    </View>
  );
}

/** 全局搜索：结果统一以图片承载文字，不再套多层硬边卡片。 */
export default function SearchScreen() {
  const t = useTokens();
  const router = useRouter();
  const [q, setQ] = useState("");
  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });
  const posts = useCommunity((s) => s.posts);
  const users = useCommunity((s) => s.users);

  const kw = q.trim().toLowerCase();
  const hitPools = useMemo(
    () =>
      kw
        ? pools.filter((pool) =>
            `${pool.title}${pool.shopName}`.toLowerCase().includes(kw),
          )
        : [],
    [kw, pools],
  );
  const hitPosts = useMemo(
    () =>
      kw ? posts.filter((post) => post.text.toLowerCase().includes(kw)) : [],
    [kw, posts],
  );
  const hitUsers = useMemo(
    () =>
      kw
        ? Object.values(users).filter((user) =>
            `${user.name}${user.lumioNo}`.toLowerCase().includes(kw),
          )
        : [],
    [kw, users],
  );
  const empty =
    kw &&
    hitPools.length === 0 &&
    hitPosts.length === 0 &&
    hitUsers.length === 0;

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View
          style={{
            width: "100%",
            maxWidth: 820,
            alignSelf: "center",
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 22,
            paddingTop: 8,
            paddingBottom: 10,
          }}
        >
          <Pressable
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/(tabs)")
            }
            hitSlop={10}
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              backgroundColor: "rgba(247,251,253,0.9)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronLeft size={21} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <View
            style={{
              flex: 1,
              height: 46,
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              borderRadius: 18,
              backgroundColor: "rgba(247,251,253,0.94)",
              paddingHorizontal: 16,
            }}
          >
            <Search color={t.aqua} size={18} strokeWidth={2.2} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="搜索奖池、动态、用户"
              placeholderTextColor={t.fgMuted}
              autoFocus
              returnKeyType="search"
              style={{
                flex: 1,
                fontSize: 14,
                fontWeight: "700",
                color: t.fg,
                paddingVertical: 0,
              }}
            />
            {q ? (
              <Pressable onPress={() => setQ("")} hitSlop={8}>
                <X size={15} color={t.fgMuted} strokeWidth={2.5} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={{
            width: "100%",
            maxWidth: 820,
            alignSelf: "center",
            paddingHorizontal: 22,
            paddingTop: 8,
            paddingBottom: 44,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!kw ? (
            <View
              style={{
                height: 310,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
                ...imageCardEdge(24),
              }}
            >
              {pools[0]?.coverUrl ? (
                <Image
                  source={pools[0].coverUrl}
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
                  padding: 21,
                }}
              >
                <WhiteEdgeWash radius={24} />
                <View
                  style={{
                    alignSelf: "flex-start",
                    maxWidth: "100%",
                    ...imageTextBubble,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "900",
                      letterSpacing: 2,
                      color: imageTitleMuted,
                    }}
                    numberOfLines={1}
                  >
                    DISCOVER LUMIO
                  </Text>
                  <Text
                    style={{
                      fontWeight: "900",
                      fontSize: 24,
                      fontFamily: displayFont,
                      color: imageTitleInk,
                      marginTop: 8,
                    }}
                    numberOfLines={1}
                  >
                    从一张喜欢的图开始
                  </Text>
                </View>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 16,
                  }}
                >
                  {HOT_WORDS.map((word) => (
                    <Pressable
                      key={word}
                      onPress={() => setQ(word)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 12,
                        backgroundColor: "rgba(255,255,255,0.16)",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: "800",
                          color: imageTextOnLightInk,
                        }}
                      >
                        {word}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </LinearGradient>
            </View>
          ) : empty ? (
            <View
              style={{
                backgroundColor: "rgba(247,251,253,0.42)",
                overflow: "hidden",
                ...softCardEdge(23),
              }}
            >
              <EmptyState
                title={`没有找到「${q.trim()}」相关内容`}
                sub="换个关键词试试吧～"
              />
            </View>
          ) : (
            <View style={{ gap: 22 }}>
              {hitPools.length > 0 ? (
                <View>
                  <ResultLabel label="扭蛋" count={hitPools.length} />
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                  >
                    {hitPools.map((pool) => (
                      <Pressable
                        key={pool.id}
                        onPress={() => router.push(`/pool/${pool.id}` as Href)}
                        style={{
                          width: "48.2%",
                          height: 220,
                          overflow: "hidden",
                          backgroundColor: t.surfaceMuted,
                          ...imageCardEdge(20),
                        }}
                      >
                        <Image
                          source={pool.coverUrl}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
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
                                fontSize: 14,
                                fontFamily: displayFont,
                                color: imageTitleInk,
                              }}
                              numberOfLines={1}
                            >
                              {pool.title}
                            </Text>
                          </View>
                        </LinearGradient>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              {hitUsers.length > 0 ? (
                <View>
                  <ResultLabel label="用户" count={hitUsers.length} />
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                  >
                    {hitUsers.map((user) => (
                      <Pressable
                        key={user.id}
                        onPress={() => router.push(`/u/${user.id}` as Href)}
                        style={{
                          width: "48.2%",
                          height: 188,
                          overflow: "hidden",
                          backgroundColor: t.surfaceMuted,
                          ...imageCardEdge(20),
                        }}
                      >
                        <Image
                          source={{ uri: user.avatar }}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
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
                                fontSize: 14,
                                color: imageTitleInk,
                              }}
                              numberOfLines={1}
                            >
                              {user.name}
                            </Text>
                          </View>
                        </LinearGradient>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              {hitPosts.length > 0 ? (
                <View>
                  <ResultLabel label="社区动态" count={hitPosts.length} />
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                  >
                    {hitPosts.map((post) => (
                      <Pressable
                        key={post.id}
                        onPress={() => router.push(`/post/${post.id}` as Href)}
                        style={{
                          width: "48.2%",
                          height: 220,
                          overflow: "hidden",
                          backgroundColor: t.surfaceMuted,
                          ...imageCardEdge(20),
                        }}
                      >
                        <Image
                          source={{ uri: post.images[0] }}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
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
                                fontWeight: "700",
                                fontSize: 12.5,
                                color: imageTitleInk,
                                lineHeight: 18,
                              }}
                              numberOfLines={1}
                            >
                              {post.text}
                            </Text>
                          </View>
                        </LinearGradient>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
