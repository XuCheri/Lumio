import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ChevronLeft, MoreHorizontal } from "lucide-react-native";

import { PostWaterfall } from "@/components/post-waterfall";
import { useAuthGuard } from "@/lib/auth-guard";
import { useCommunity } from "@/store/community";
import { useTokens } from "@/theme/tokens";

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
  // 自己的动态：置顶优先
  const mine = posts.filter((p) => p.userId === id).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const collected = posts.filter((p) => p.collected);
  const list = tab === "posts" ? mine : collected;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* banner + 资料 */}
        <View style={{ backgroundColor: t.violet, paddingBottom: 16, overflow: "hidden" }}>
          <View style={{ position: "absolute", width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(255,255,255,0.2)", top: -30, right: 0 }} />
          <SafeAreaView edges={["top"]}>
            <View style={{ height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14 }}>
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/community"))} hitSlop={8}>
                <ChevronLeft size={24} color="#fff" strokeWidth={2.4} />
              </Pressable>
              <MoreHorizontal size={22} color="#fff" strokeWidth={2} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingTop: 6 }}>
              <Image source={{ uri: user?.avatar }} style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: "#fff" }} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: "800", fontSize: 20, color: "#fff" }} numberOfLines={1}>{user?.name ?? "用户"}</Text>
                <Text style={{ fontSize: 11.5, color: "rgba(255,255,255,0.9)", fontWeight: "600", marginTop: 3 }}>LUMIO 号：{user?.lumioNo}</Text>
              </View>
            </View>
            <Text style={{ paddingHorizontal: 18, paddingTop: 12, color: "rgba(255,255,255,0.95)", fontSize: 12.5, fontWeight: "500", lineHeight: 19 }}>{user?.bio}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 22, paddingHorizontal: 18, paddingTop: 14 }}>
              <Text style={{ color: "#fff" }}><Text style={{ fontWeight: "800", fontSize: 16 }}>{user?.postCount ?? 0}</Text> <Text style={{ fontSize: 11, opacity: 0.85, fontWeight: "600" }}>动态</Text></Text>
              <Text style={{ color: "#fff" }}><Text style={{ fontWeight: "800", fontSize: 16 }}>{user?.following ?? 0}</Text> <Text style={{ fontSize: 11, opacity: 0.85, fontWeight: "600" }}>关注</Text></Text>
              <Text style={{ color: "#fff" }}><Text style={{ fontWeight: "800", fontSize: 16 }}>{user?.followers ?? 0}</Text> <Text style={{ fontSize: 11, opacity: 0.85, fontWeight: "600" }}>粉丝</Text></Text>
              {isMe ? (
                <Pressable onPress={() => router.push("/profile/edit" as Href)} style={{ marginLeft: "auto", height: 34, paddingHorizontal: 18, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.25)" }}>
                  <Text style={{ fontWeight: "800", fontSize: 13, color: "#fff" }}>编辑资料</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => id && guard({ run: () => toggleFollow(id) })}
                  style={{ marginLeft: "auto", height: 34, paddingHorizontal: 22, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: user?.isFollowing ? "rgba(255,255,255,0.25)" : "#fff" }}
                >
                  <Text style={{ fontWeight: "800", fontSize: 13, color: user?.isFollowing ? "#fff" : t.aqua }}>{user?.isFollowing ? "已关注" : "+ 关注"}</Text>
                </Pressable>
              )}
            </View>
          </SafeAreaView>
        </View>

        {/* tabs */}
        <View style={{ flexDirection: "row", gap: 26, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12 }}>
          {([["posts", isMe ? "我的动态" : "ta 的动态"], ["collected", isMe ? "我的收藏" : "ta 的收藏"]] as const).map(([k, l]) => {
            const on = tab === k;
            return (
              <Pressable key={k} onPress={() => setTab(k)} style={{ position: "relative" }}>
                <Text style={{ fontWeight: on ? "800" : "700", fontSize: 15, color: on ? t.fg : t.fgMuted }}>{l}</Text>
                {on ? <View style={{ position: "absolute", bottom: -6, left: "50%", marginLeft: -10, width: 20, height: 3, borderRadius: 2, backgroundColor: t.aqua }} /> : null}
              </Pressable>
            );
          })}
        </View>

        {isMe && tab === "posts" && mine.length > 0 ? (
          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", paddingHorizontal: 16, paddingBottom: 10 }}>点右上角「置顶」可将动态固定到主页顶部</Text>
        ) : null}

        {list.length === 0 ? (
          <View style={{ padding: 48, alignItems: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>{tab === "posts" ? "还没有发布动态" : "还没有收藏"}</Text>
          </View>
        ) : (
          <PostWaterfall posts={list} showAuthor={false} pinnable={isMe && tab === "posts"} />
        )}
      </ScrollView>
    </View>
  );
}
