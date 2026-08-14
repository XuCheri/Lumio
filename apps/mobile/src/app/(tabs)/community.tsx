import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { Bell, Heart, Plus, Search } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SceneBackground } from "@/components/scene-bg";
import { GalleryGroup, WhiteEdgeWash } from "@/components/ui";
import { useAuthGuard } from "@/lib/auth-guard";
import { useCommunity } from "@/store/community";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

type Tab = "rec" | "follow" | "topic";
const TABS: { key: Tab; label: string }[] = [
  { key: "rec", label: "推荐" },
  { key: "follow", label: "关注" },
  { key: "topic", label: "话题" },
];

const overlayText = {
  textShadowColor: "rgba(6, 20, 28, 0.42)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 7,
} as const;

function formatCount(value: number) {
  if (value >= 10000)
    return `${(value / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(value);
}

export default function CommunityScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const posts = useCommunity((s) => s.posts);
  const topics = useCommunity((s) => s.topics);
  const users = useCommunity((s) => s.users);
  const [tab, setTab] = useState<Tab>("rec");

  const feed =
    tab === "follow"
      ? posts.filter((post) => users[post.userId]?.isFollowing)
      : posts;

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 112 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              width: "100%",
              maxWidth: 760,
              alignSelf: "center",
              paddingTop: 8,
            }}
          >
            <View
              style={{
                paddingHorizontal: 22,
                flexDirection: "row",
                alignItems: "flex-end",
                justifyContent: "space-between",
              }}
            >
              <View>
                <Text
                  style={{
                    color: t.aqua,
                    fontSize: 9,
                    fontWeight: "800",
                    letterSpacing: 3,
                  }}
                >
                  DISCOVER / COMMUNITY
                </Text>
                <Text
                  style={{
                    color: t.fg,
                    fontWeight: "800",
                    fontSize: 28,
                    letterSpacing: 0.5,
                    marginTop: 3,
                    fontFamily: displayFont,
                  }}
                >
                  动态社区
                </Text>
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 20 }}
              >
                <Pressable
                  hitSlop={12}
                  onPress={() => router.push("/notifications" as Href)}
                  style={({ pressed }) => ({
                    position: "relative",
                    opacity: pressed ? 0.45 : 1,
                  })}
                >
                  <Bell size={20} color={t.fg} strokeWidth={1.8} />
                  <View
                    style={{
                      position: "absolute",
                      top: -1,
                      right: 0,
                      width: 4,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: t.aqua,
                    }}
                  />
                </Pressable>
                <Pressable
                  hitSlop={12}
                  onPress={() => guard({ to: "/community/compose" as Href })}
                  style={({ pressed }) => ({ opacity: pressed ? 0.45 : 1 })}
                >
                  <Plus size={23} color={t.fg} strokeWidth={1.8} />
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={() => router.push("/search" as Href)}
              style={({ pressed }) => ({
                marginHorizontal: 22,
                marginTop: 18,
                height: 47,
                ...softCardEdge(18),
                backgroundColor: "rgba(255,255,255,0.3)",
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 18,
                opacity: pressed ? 0.68 : 1,
              })}
            >
              <Search size={16} color={t.fgMuted} strokeWidth={1.8} />
              <Text
                style={{ color: t.fgMuted, fontSize: 12.5, fontWeight: "600" }}
              >
                搜索创作者、作品与话题
              </Text>
            </Pressable>

            <View
              style={{
                marginHorizontal: 22,
                marginTop: 18,
                paddingBottom: 13,
                borderBottomWidth: 0.6,
                borderBottomColor: "rgba(255,255,255,0.58)",
                flexDirection: "row",
                alignItems: "center",
                gap: 28,
              }}
            >
              {TABS.map((item) => {
                const active = tab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    hitSlop={8}
                    onPress={() => setTab(item.key)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                      opacity: pressed ? 0.5 : 1,
                    })}
                  >
                    {active ? (
                      <View
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: t.aqua,
                        }}
                      />
                    ) : null}
                    <Text
                      style={{
                        color: active ? t.fg : t.fgMuted,
                        fontSize: active ? 16 : 14,
                        fontWeight: active ? "800" : "600",
                        letterSpacing: active ? 0.5 : 0,
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {tab === "topic" ? (
              <GalleryGroup
                style={{
                  marginHorizontal: 22,
                  marginTop: 14,
                  gap: 10,
                  flexDirection: "row",
                  flexWrap: "wrap",
                }}
              >
                {topics.map((topic, index) => (
                  <Pressable
                    key={topic.id}
                    onPress={() => router.push(`/topic/${topic.id}` as Href)}
                    style={({ pressed }) => ({
                      width: index === 0 ? "100%" : "48.4%",
                      height: index === 0 ? 188 : 170,
                      overflow: "hidden",
                      backgroundColor: "rgba(255,255,255,0.2)",
                      opacity: pressed ? 0.84 : 1,
                      ...softCardEdge(18),
                    })}
                  >
                    <Image
                      source={{ uri: topic.cover }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                      transition={160}
                    />
                    <LinearGradient
                      colors={[
                        "rgba(10,27,36,0.02)",
                        "rgba(10,27,36,0.12)",
                        "rgba(10,27,36,0.78)",
                      ]}
                      locations={[0, 0.42, 1]}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: 0,
                        bottom: 0,
                        justifyContent: "space-between",
                        padding: 16,
                      }}
                    >
                      <WhiteEdgeWash radius={18} />
                      <Text
                        style={[
                          {
                            color: "rgba(255,255,255,0.72)",
                            fontSize: 8.5,
                            fontWeight: "800",
                            letterSpacing: 1.8,
                          },
                          overlayText,
                        ]}
                      >
                        TOPIC 0{index + 1}
                        {topic.hot ? "  ·  TRENDING" : ""}
                      </Text>
                      <View>
                        <Text
                          numberOfLines={1}
                          style={[
                            {
                              color: "#fff",
                              fontSize: index === 0 ? 23 : 20,
                              fontWeight: "800",
                              fontFamily: displayFont,
                            },
                            overlayText,
                          ]}
                        >
                          #{topic.name}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            {
                              color: "rgba(255,255,255,0.78)",
                              fontSize: 11,
                              fontWeight: "600",
                              marginTop: 4,
                            },
                            overlayText,
                          ]}
                        >
                          {topic.desc}
                        </Text>
                        <Text
                          style={[
                            {
                              color: "rgba(255,255,255,0.62)",
                              fontSize: 9.5,
                              fontWeight: "600",
                              marginTop: 5,
                            },
                            overlayText,
                          ]}
                        >
                          {topic.join} 人参与 · {topic.posts} 条动态
                        </Text>
                      </View>
                    </LinearGradient>
                  </Pressable>
                ))}
              </GalleryGroup>
            ) : feed.length === 0 ? (
              <View
                style={{
                  minHeight: 260,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  paddingHorizontal: 40,
                }}
              >
                <Text
                  style={{
                    color: t.aqua,
                    fontSize: 9,
                    fontWeight: "800",
                    letterSpacing: 2.4,
                  }}
                >
                  NOTHING HERE YET
                </Text>
                <Text
                  style={{
                    color: t.fgMuted,
                    fontSize: 13,
                    fontWeight: "600",
                    textAlign: "center",
                  }}
                >
                  还没有关注的人的动态，去推荐看看吧
                </Text>
              </View>
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  paddingHorizontal: 22,
                  paddingTop: 14,
                  gap: 10,
                }}
              >
                {[0, 1].map((column) => (
                  <View key={column} style={{ flex: 1, gap: 10 }}>
                    {feed
                      .filter((_, index) => index % 2 === column)
                      .map((post) => {
                        const author = users[post.userId];
                        return (
                          <Pressable
                            key={post.id}
                            onPress={() =>
                              router.push(`/post/${post.id}` as Href)
                            }
                            style={({ pressed }) => ({
                              height: post.h + 58,
                              overflow: "hidden",
                              backgroundColor: "rgba(255,255,255,0.2)",
                              opacity: pressed ? 0.84 : 1,
                              ...softCardEdge(21),
                            })}
                          >
                            <Image
                              source={{ uri: post.images[0] }}
                              style={{ width: "100%", height: "100%" }}
                              contentFit="cover"
                              transition={160}
                            />
                            <LinearGradient
                              colors={[
                                "rgba(8,24,32,0)",
                                "rgba(8,24,32,0.12)",
                                "rgba(8,24,32,0.82)",
                              ]}
                              locations={[0, 0.38, 1]}
                              style={{
                                position: "absolute",
                                left: 0,
                                right: 0,
                                top: 0,
                                bottom: 0,
                                justifyContent: "flex-end",
                                padding: 12,
                              }}
                            >
                              <WhiteEdgeWash radius={21} />
                              <Text
                                numberOfLines={3}
                                style={[
                                  {
                                    color: "#fff",
                                    fontSize: 12.5,
                                    lineHeight: 17,
                                    fontWeight: "700",
                                  },
                                  overlayText,
                                ]}
                              >
                                {post.text}
                              </Text>
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  marginTop: 9,
                                }}
                              >
                                <Image
                                  source={{ uri: author?.avatar }}
                                  style={{
                                    width: 20,
                                    height: 20,
                                    borderRadius: 10,
                                    borderWidth: 0.7,
                                    borderColor: "rgba(255,255,255,0.7)",
                                  }}
                                  contentFit="cover"
                                />
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    {
                                      color: "rgba(255,255,255,0.78)",
                                      fontSize: 9.5,
                                      fontWeight: "700",
                                      marginLeft: 6,
                                      flex: 1,
                                    },
                                    overlayText,
                                  ]}
                                >
                                  {author?.name ?? "用户"}
                                </Text>
                                <Heart
                                  size={12}
                                  color="rgba(255,255,255,0.82)"
                                  fill={
                                    post.liked
                                      ? "rgba(255,255,255,0.86)"
                                      : "transparent"
                                  }
                                  strokeWidth={1.8}
                                />
                                <Text
                                  style={[
                                    {
                                      color: "rgba(255,255,255,0.76)",
                                      fontSize: 9,
                                      fontWeight: "700",
                                      marginLeft: 3,
                                    },
                                    overlayText,
                                  ]}
                                >
                                  {formatCount(post.likes)}
                                </Text>
                              </View>
                            </LinearGradient>

                            {post.images.length > 1 ? (
                              <Text
                                style={[
                                  {
                                    position: "absolute",
                                    right: 12,
                                    top: 11,
                                    color: "rgba(255,255,255,0.88)",
                                    fontSize: 9,
                                    fontWeight: "800",
                                    letterSpacing: 1,
                                  },
                                  overlayText,
                                ]}
                              >
                                {String(post.images.length).padStart(2, "0")}
                              </Text>
                            ) : null}
                          </Pressable>
                        );
                      })}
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
