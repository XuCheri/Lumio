import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { Bell, ChevronRight, Plus, Search } from "lucide-react-native";

import { PostWaterfall } from "@/components/post-waterfall";
import { SceneBackground } from "@/components/scene-bg";
import { useAuthGuard } from "@/lib/auth-guard";
import { useCommunity } from "@/store/community";
import { shadow, useTokens } from "@/theme/tokens";

type Tab = "rec" | "follow" | "topic";
const TABS: { key: Tab; label: string }[] = [
  { key: "rec", label: "推荐" },
  { key: "follow", label: "关注" },
  { key: "topic", label: "话题" },
];

export default function CommunityScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const posts = useCommunity((s) => s.posts);
  const topics = useCommunity((s) => s.topics);
  const users = useCommunity((s) => s.users);
  const [tab, setTab] = useState<Tab>("rec");

  const feed = tab === "follow" ? posts.filter((p) => users[p.userId]?.isFollowing) : posts;

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView contentContainerStyle={{ paddingBottom: 96 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          {/* 标题 + 搜索 + 铃铛 */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 4 }}>
            <Text style={{ fontWeight: "800", fontSize: 22, color: t.fg }}>动态社区</Text>
            <Pressable onPress={() => router.push("/search" as Href)} style={{ flex: 1, height: 36, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 14 }}>
              <Search size={15} color={t.fgMuted} strokeWidth={2.2} />
              <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "600" }}>搜索头像 / 话题</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/notifications" as Href)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }}>
              <Bell size={19} color={t.fg} strokeWidth={2} />
              <View style={{ position: "absolute", top: 7, right: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: t.danger, borderWidth: 1.5, borderColor: t.bg }} />
            </Pressable>
          </View>

          {/* tabs */}
          <View style={{ flexDirection: "row", gap: 22, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12 }}>
            {TABS.map((tb) => {
              const on = tb.key === tab;
              return (
                <Pressable key={tb.key} onPress={() => setTab(tb.key)} style={{ position: "relative" }}>
                  <Text style={{ fontWeight: on ? "800" : "700", fontSize: 16, color: on ? t.fg : t.fgMuted }}>{tb.label}</Text>
                  {on ? <View style={{ position: "absolute", bottom: -6, left: "50%", marginLeft: -10, width: 20, height: 3, borderRadius: 2, backgroundColor: t.aqua }} /> : null}
                </Pressable>
              );
            })}
          </View>

          {/* 内容 */}
          {tab === "topic" ? (
            <View style={{ paddingHorizontal: 16, gap: 10, paddingTop: 2 }}>
              {topics.map((tp) => (
                <Pressable
                  key={tp.id}
                  onPress={() => router.push(`/topic/${tp.id}` as Href)}
                  style={[{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.surface, borderRadius: 18, padding: 10 }, shadow(t, "sm")]}
                >
                  <Image source={{ uri: tp.cover }} style={{ width: 64, height: 64, borderRadius: 14 }} contentFit="cover" transition={140} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={{ fontWeight: "800", fontSize: 15, color: t.aqua }}>#{tp.name}</Text>
                      {tp.hot ? (
                        <View style={{ backgroundColor: "#F08CA0", paddingHorizontal: 6, paddingVertical: 1, borderRadius: 7 }}>
                          <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>HOT</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginTop: 5 }} numberOfLines={1}>{tp.desc}</Text>
                    <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "700", marginTop: 5 }}>{tp.join} 人参与 · {tp.posts} 条动态</Text>
                  </View>
                  <ChevronRight size={16} color={t.border} strokeWidth={2.2} />
                </Pressable>
              ))}
            </View>
          ) : feed.length === 0 ? (
            <View style={{ padding: 48, alignItems: "center", gap: 8 }}>
              <Text style={{ fontSize: 34 }}>🫧</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>还没有关注的人的动态，去推荐看看吧～</Text>
            </View>
          ) : (
            <PostWaterfall posts={feed} />
          )}
        </SafeAreaView>
      </ScrollView>

      {/* 发布帖子 悬浮 ➕ 按钮 */}
      <Pressable
        onPress={() => guard({ to: "/community/compose" as Href })}
        style={[{ position: "absolute", right: 20, bottom: 96, width: 58, height: 58, borderRadius: 29, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }, shadow(t, "lg")]}
      >
        <Plus size={28} color="#fff" strokeWidth={2.8} />
      </Pressable>
    </View>
  );
}
