import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { Heart, Pin, Repeat2 } from "lucide-react-native";

import { WhiteEdgeWash } from "@/components/ui";
import { useCommunity, type CommPost } from "@/store/community";
import {
  imageCardEdge,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  useTokens,
} from "@/theme/tokens";

export function fmtK(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

/** 2 列瀑布流。showAuthor=false 只显示点赞（主页用）；pinnable=true 显示置顶角标按钮（自己主页用）。 */
export function PostWaterfall({
  posts,
  showAuthor = true,
  pinnable = false,
}: {
  posts: CommPost[];
  showAuthor?: boolean;
  pinnable?: boolean;
}) {
  const t = useTokens();
  const router = useRouter();
  const users = useCommunity((s) => s.users);
  const togglePin = useCommunity((s) => s.togglePin);

  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      {[0, 1].map((col) => (
        <View key={col} style={{ flex: 1, gap: 12 }}>
          {posts
            .filter((_, i) => i % 2 === col)
            .map((p) => {
              const u = users[p.userId];
              return (
                <View
                  key={p.id}
                  style={[
                    {
                      borderRadius: 20,
                      overflow: "hidden",
                      backgroundColor: t.surfaceMuted,
                    },
                    imageCardEdge(20),
                  ]}
                >
                  <Pressable
                    onPress={() => router.push(`/post/${p.id}` as Href)}
                  >
                    <View style={{ height: p.h + 70 }}>
                      <Image
                        source={{ uri: p.images[0] }}
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                        transition={160}
                      />
                      <LinearGradient
                        colors={imageTitleWashColors}
                        locations={[0.58, 0.82, 1]}
                        style={{
                          position: "absolute",
                          inset: 0,
                          justifyContent: "flex-end",
                          padding: 12,
                        }}
                      >
                        <WhiteEdgeWash radius={20} />
                        <View
                          style={{
                            ...imageTextBubbleCompact,
                            alignSelf: "flex-start",
                            maxWidth: "100%",
                          }}
                        >
                          <Text
                            style={{
                              fontWeight: "700",
                              color: imageTitleInk,
                              fontSize: 12.5,
                              lineHeight: 18,
                            }}
                            numberOfLines={1}
                          >
                            {p.text}
                          </Text>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              marginTop: 5,
                            }}
                          >
                            {showAuthor ? (
                              <>
                                <Image
                                  source={{ uri: u?.avatar }}
                                  style={{
                                    width: 20,
                                    height: 20,
                                    borderRadius: 10,
                                  }}
                                  contentFit="cover"
                                />
                                <Text
                                  style={{
                                    fontSize: 10.5,
                                    color: imageTitleMuted,
                                    fontWeight: "700",
                                    marginLeft: 6,
                                    flex: 1,
                                  }}
                                  numberOfLines={1}
                                >
                                  {u?.name ?? "用户"}
                                </Text>
                              </>
                            ) : (
                              <View style={{ flex: 1 }} />
                            )}
                            <Heart
                              size={13}
                              color={imageTitleInk}
                              fill={p.liked ? imageTitleInk : "transparent"}
                              strokeWidth={1.6}
                            />
                            <Text
                              style={{
                                fontSize: 10,
                                color: imageTitleMuted,
                                fontWeight: "700",
                                marginLeft: 3,
                              }}
                            >
                              {fmtK(p.likes)}
                            </Text>
                          </View>
                        </View>
                      </LinearGradient>
                    </View>
                  </Pressable>

                  {/* 左上：置顶 / 转发 标记 */}
                  {p.pinned ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 9,
                        left: 9,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 3,
                        backgroundColor: "rgba(18,35,43,0.34)",
                        borderRadius: 12,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                      }}
                    >
                      <Pin size={9} color="#fff" strokeWidth={2.6} />
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: "800",
                          color: "#fff",
                        }}
                      >
                        置顶
                      </Text>
                    </View>
                  ) : p.repostOf ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 9,
                        left: 9,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 3,
                        backgroundColor: "rgba(18,35,43,0.28)",
                        borderWidth: 0,
                        borderRadius: 12,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                      }}
                    >
                      <Repeat2 size={9} color="#fff" strokeWidth={2.6} />
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: "800",
                          color: "#fff",
                        }}
                      >
                        转发
                      </Text>
                    </View>
                  ) : null}

                  {/* 右上：可置顶时显示置顶开关；否则多图角标 */}
                  {pinnable ? (
                    <Pressable
                      onPress={() => togglePin(p.id)}
                      hitSlop={6}
                      style={{
                        position: "absolute",
                        top: 9,
                        right: 9,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 3,
                        backgroundColor: p.pinned
                          ? "rgba(18,35,43,0.56)"
                          : "rgba(18,35,43,0.28)",
                        borderWidth: 0,
                        borderRadius: 13,
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                      }}
                    >
                      <Pin size={11} color="#fff" strokeWidth={2.4} />
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: "800",
                          color: "#fff",
                        }}
                      >
                        {p.pinned ? "取消" : "置顶"}
                      </Text>
                    </Pressable>
                  ) : p.images.length > 1 ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 9,
                        right: 9,
                        backgroundColor: "rgba(18,35,43,0.28)",
                        borderWidth: 0,
                        borderRadius: 12,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: "800",
                          color: "#fff",
                        }}
                      >
                        {p.images.length}图
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
        </View>
      ))}
    </View>
  );
}
