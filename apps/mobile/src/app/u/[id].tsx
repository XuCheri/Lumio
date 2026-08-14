import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ChevronLeft, MoreHorizontal } from "lucide-react-native";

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

export default function UserProfileScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useCommunity((s) => (id ? s.users[id] : undefined));
  const posts = useCommunity((s) => s.posts);
  const toggleFollow = useCommunity((s) => s.toggleFollow);
  const me = useCommunity((s) => s.me);
  const [tab, setTab] = useState<"posts" | "collected">("posts");

  const isMe = id === me;
  const mine = posts
    .filter((post) => post.userId === id)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const collected = posts.filter((post) => post.collected);
  const list = tab === "posts" ? mine : collected;
  const uniformList = list.map((post) => ({ ...post, h: 176 }));
  const hero = mine[0]?.images[0] ?? user?.avatar;

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              width: "100%",
              maxWidth: 760,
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
                LUMIO PROFILE
              </Text>
              <Pressable
                hitSlop={10}
                style={{
                  position: "absolute",
                  right: 0,
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: "rgba(247,251,253,0.84)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MoreHorizontal size={20} color={t.fg} strokeWidth={2} />
              </Pressable>
            </View>

            <View
              style={{
                height: 300,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
                ...softCardEdge(24),
              }}
            >
              {hero ? (
                <Image
                  source={{ uri: hero }}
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
                  <Image
                    source={{ uri: user?.avatar }}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 32,
                      backgroundColor: t.surfaceMuted,
                    }}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontWeight: "900",
                        fontSize: 22,
                        fontFamily: displayFont,
                        color: imageTitleInk,
                      }}
                      numberOfLines={1}
                    >
                      {user?.name ?? "用户"}
                    </Text>
                    <Text
                      style={{
                        fontSize: 10.5,
                        color: imageTitleMuted,
                        fontWeight: "700",
                        marginTop: 3,
                      }}
                    >
                      LUMIO 号：{user?.lumioNo}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      isMe
                        ? router.push("/profile/edit" as Href)
                        : id && guard({ run: () => toggleFollow(id) })
                    }
                    style={{
                      paddingHorizontal: 13,
                      paddingVertical: 8,
                      borderRadius: 16,
                      backgroundColor: isMe
                        ? "rgba(255,255,255,0.18)"
                        : user?.isFollowing
                          ? "rgba(255,255,255,0.18)"
                          : "rgba(5,15,20,0.64)",
                    }}
                  >
                    <Text
                      style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}
                    >
                      {isMe
                        ? "编辑资料"
                        : user?.isFollowing
                          ? "已关注"
                          : "+ 关注"}
                    </Text>
                  </Pressable>
                </View>
                <Text
                  style={{
                    paddingTop: 12,
                    color: imageTitleMuted,
                    fontSize: 12.5,
                    fontWeight: "600",
                    lineHeight: 19,
                  }}
                  numberOfLines={2}
                >
                  {user?.bio}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 18,
                    marginTop: 12,
                  }}
                >
                  <Text
                    style={{
                      color: imageTitleMuted,
                      fontSize: 11,
                      fontWeight: "800",
                    }}
                  >
                    {user?.postCount ?? 0} 动态
                  </Text>
                  <Text
                    style={{
                      color: imageTitleMuted,
                      fontSize: 11,
                      fontWeight: "800",
                    }}
                  >
                    {user?.following ?? 0} 关注
                  </Text>
                  <Text
                    style={{
                      color: imageTitleMuted,
                      fontSize: 11,
                      fontWeight: "800",
                    }}
                  >
                    {user?.followers ?? 0} 粉丝
                  </Text>
                </View>
              </LinearGradient>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 24,
                marginTop: 18,
                marginBottom: 8,
                paddingHorizontal: 4,
              }}
            >
              {(
                [
                  ["posts", isMe ? "我的动态" : "ta 的动态"],
                  ["collected", isMe ? "我的收藏" : "ta 的收藏"],
                ] as const
              ).map(([key, label]) => {
                const active = tab === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setTab(key)}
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
                  fontSize: 10.5,
                  color: t.fgMuted,
                  fontWeight: "700",
                }}
              >
                {list.length} 篇
              </Text>
            </View>

            {isMe && tab === "posts" && mine.length > 0 ? (
              <Text
                style={{
                  fontSize: 10.5,
                  color: t.fgMuted,
                  fontWeight: "600",
                  paddingHorizontal: 4,
                  paddingBottom: 9,
                }}
              >
                长按作品可管理主页置顶
              </Text>
            ) : null}

            {list.length === 0 ? (
              <View
                style={{
                  padding: 48,
                  alignItems: "center",
                  backgroundColor: "rgba(247,251,253,0.42)",
                  ...softCardEdge(21),
                }}
              >
                <Text
                  style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}
                >
                  {tab === "posts" ? "还没有发布动态" : "还没有收藏"}
                </Text>
              </View>
            ) : (
              <PostWaterfall
                posts={uniformList}
                showAuthor={false}
                pinnable={isMe && tab === "posts"}
              />
            )}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
