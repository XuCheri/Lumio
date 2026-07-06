import { Image } from "expo-image";
import { Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { Heart, Pin, Repeat2 } from "lucide-react-native";

import { useCommunity, type CommPost } from "@/store/community";
import { shadow, useTokens } from "@/theme/tokens";

export function fmtK(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

/** 2 列瀑布流。showAuthor=false 只显示点赞（主页用）；pinnable=true 显示置顶角标按钮（自己主页用）。 */
export function PostWaterfall({ posts, showAuthor = true, pinnable = false }: { posts: CommPost[]; showAuthor?: boolean; pinnable?: boolean }) {
  const t = useTokens();
  const router = useRouter();
  const users = useCommunity((s) => s.users);
  const togglePin = useCommunity((s) => s.togglePin);

  return (
    <View style={{ flexDirection: "row", paddingHorizontal: 12, gap: 9 }}>
      {[0, 1].map((col) => (
        <View key={col} style={{ flex: 1, gap: 9 }}>
          {posts
            .filter((_, i) => i % 2 === col)
            .map((p) => {
              const u = users[p.userId];
              return (
                <View key={p.id} style={[{ borderRadius: 18, overflow: "hidden", backgroundColor: t.glassBg, borderWidth: 1.5, borderColor: t.glassBorder }, shadow(t, "sm")]}>
                  <Pressable onPress={() => router.push(`/post/${p.id}` as Href)}>
                    <View style={{ height: p.h }}>
                      <Image source={{ uri: p.images[0] }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
                    </View>
                    <View style={{ padding: 10 }}>
                      <Text style={{ fontSize: 12.5, fontWeight: "600", color: t.fg, lineHeight: 18 }} numberOfLines={2}>
                        {p.text}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 9 }}>
                        {showAuthor ? (
                          <>
                            <Image source={{ uri: u?.avatar }} style={{ width: 20, height: 20, borderRadius: 10 }} contentFit="cover" />
                            <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "700", marginLeft: 6, flex: 1 }} numberOfLines={1}>
                              {u?.name ?? "用户"}
                            </Text>
                          </>
                        ) : (
                          <View style={{ flex: 1 }} />
                        )}
                        <Heart size={13} color="#F08CA0" fill={p.liked ? "#F08CA0" : "#F8C8D6"} strokeWidth={1.6} />
                        <Text style={{ fontSize: 10, color: t.fgMuted, fontWeight: "700", marginLeft: 3 }}>{fmtK(p.likes)}</Text>
                      </View>
                    </View>
                  </Pressable>

                  {/* 左上：置顶 / 转发 标记 */}
                  {p.pinned ? (
                    <View style={{ position: "absolute", top: 7, left: 7, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "#D99A2E", borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2 }}>
                      <Pin size={9} color="#fff" strokeWidth={2.6} />
                      <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>置顶</Text>
                    </View>
                  ) : p.repostOf ? (
                    <View style={{ position: "absolute", top: 7, left: 7, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(22,36,63,0.5)", borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2 }}>
                      <Repeat2 size={9} color="#fff" strokeWidth={2.6} />
                      <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>转发</Text>
                    </View>
                  ) : null}

                  {/* 右上：可置顶时显示置顶开关；否则多图角标 */}
                  {pinnable ? (
                    <Pressable
                      onPress={() => togglePin(p.id)}
                      hitSlop={6}
                      style={{ position: "absolute", top: 7, right: 7, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: p.pinned ? "rgba(217,154,46,0.95)" : "rgba(22,36,63,0.6)", borderRadius: 11, paddingHorizontal: 8, paddingVertical: 3 }}
                    >
                      <Pin size={11} color="#fff" strokeWidth={2.4} />
                      <Text style={{ fontSize: 10, fontWeight: "800", color: "#fff" }}>{p.pinned ? "取消" : "置顶"}</Text>
                    </Pressable>
                  ) : p.images.length > 1 ? (
                    <View style={{ position: "absolute", top: 7, right: 7, backgroundColor: "rgba(22,36,63,0.5)", borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2 }}>
                      <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>{p.images.length}图</Text>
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
