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
  const posts = allPosts.filter((p) => (id ? p.topics.includes(id) : false));

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* banner */}
        <View style={{ backgroundColor: "#5C93EF", paddingBottom: 26, overflow: "hidden" }}>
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
