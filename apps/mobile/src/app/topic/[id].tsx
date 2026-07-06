import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { PostWaterfall } from "@/components/post-waterfall";
import { useAuthGuard } from "@/lib/auth-guard";
import { useCommunity } from "@/store/community";
import { shadow, useTokens } from "@/theme/tokens";

export default function TopicScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();
  const topic = useCommunity((s) => s.topics.find((x) => x.id === id));
  const allPosts = useCommunity((s) => s.posts);
  const [sort, setSort] = useState<"new" | "hot">("new");
  const filtered = allPosts.filter((p) => (id ? p.topics.includes(id) : false));
  const posts = sort === "hot" ? [...filtered].sort((a, b) => b.likes - a.likes) : filtered;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* banner */}
        <View style={{ backgroundColor: "#B79CF5", paddingBottom: 26, overflow: "hidden" }}>
          <View style={{ position: "absolute", width: 160, height: 160, borderRadius: 80, backgroundColor: "rgba(255,255,255,0.22)", top: -40, right: -20 }} />
          <SafeAreaView edges={["top"]}>
            <View style={{ height: 44, justifyContent: "center", paddingHorizontal: 14 }}>
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/community"))} hitSlop={8}>
                <ChevronLeft size={24} color="#fff" strokeWidth={2.4} />
              </Pressable>
            </View>
            <View style={{ paddingHorizontal: 18, paddingTop: 8 }}>
              <Text style={{ fontWeight: "900", fontSize: 26, color: "#fff" }}>#{topic?.name ?? ""}</Text>
              <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.92)", fontWeight: "600", marginTop: 6, lineHeight: 18 }}>{topic?.desc}</Text>
            </View>
          </SafeAreaView>
        </View>

        {/* stat bar */}
        <View style={[{ flexDirection: "row", alignItems: "center", marginHorizontal: 16, marginTop: -18, backgroundColor: t.surface, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14 }, shadow(t, "md")]}>
          <View>
            <Text style={{ fontWeight: "800", fontSize: 17, color: t.fg }}>{topic?.join ?? "0"}</Text>
            <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "600" }}>参与</Text>
          </View>
          <View style={{ width: 1, height: 26, backgroundColor: t.border, marginHorizontal: 18 }} />
          <View>
            <Text style={{ fontWeight: "800", fontSize: 17, color: t.fg }}>{topic?.posts ?? "0"}</Text>
            <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "600" }}>动态</Text>
          </View>
          <Pressable
            onPress={() => guard({ to: "/community/compose" as Href })}
            style={[{ marginLeft: "auto", height: 36, paddingHorizontal: 22, borderRadius: 18, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>+ 参与</Text>
          </Pressable>
        </View>

        {/* 排序：最新 / 最热 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 16 }}>
          {([["new", "最新"], ["hot", "最热"]] as const).map(([k, l]) => {
            const on = sort === k;
            return (
              <Pressable
                key={k}
                onPress={() => setSort(k)}
                style={{ height: 30, paddingHorizontal: 16, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.aqua : t.surfaceMuted }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: "800", color: on ? "#fff" : t.fgMuted }}>{l}</Text>
              </Pressable>
            );
          })}
          {sort === "hot" ? <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginLeft: 2 }}>按点赞量排序</Text> : null}
        </View>

        {/* waterfall */}
        <View style={{ paddingTop: 14 }}>
          {posts.length === 0 ? (
            <View style={{ padding: 48, alignItems: "center" }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>该话题还没有动态，来发第一条吧～</Text>
            </View>
          ) : (
            <PostWaterfall posts={posts} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}
