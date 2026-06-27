import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { Bell, ChevronLeft } from "lucide-react-native";

import { useCommunity } from "@/store/community";
import { useTokens } from "@/theme/tokens";

const thumb = (s: string) => `https://picsum.photos/seed/lumio-ntf-${s}/120/120`;

type Notif =
  | { id: string; type: "like" | "comment"; userId: string; text?: string; cover: string; time: string }
  | { id: string; type: "follow"; userId: string; time: string }
  | { id: string; type: "system"; text: string; time: string };

const NOTIFS: Notif[] = [
  { id: "n1", type: "like", userId: "u2", cover: thumb("1"), time: "5 分钟前" },
  { id: "n2", type: "comment", userId: "u5", text: "隐藏款的金光好梦幻，恭喜欧皇！", cover: thumb("2"), time: "1 小时前" },
  { id: "n3", type: "follow", userId: "u3", time: "3 小时前" },
  { id: "n4", type: "like", userId: "u6", cover: thumb("3"), time: "昨天" },
  { id: "n5", type: "system", text: "你的动态「荧光夜游」上了今日精选 🎉", time: "昨天" },
];

export default function NotificationsScreen() {
  const t = useTokens();
  const router = useRouter();
  const users = useCommunity((s) => s.users);
  const toggleFollow = useCommunity((s) => s.toggleFollow);

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/community"))} hitSlop={8} style={{ position: "absolute", left: 16 }}>
              <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>消息</Text>
          </View>

          <View style={{ paddingHorizontal: 16, paddingTop: 6 }}>
            {NOTIFS.map((n) => {
              if (n.type === "system") {
                return (
                  <View key={n.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.border + "66" }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.aqua + "1A", alignItems: "center", justifyContent: "center" }}>
                      <Bell size={20} color={t.aqua} strokeWidth={2.2} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 13.5, color: t.fg, fontWeight: "600", lineHeight: 20 }}>{n.text}</Text>
                      <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginTop: 3 }}>{n.time}</Text>
                    </View>
                  </View>
                );
              }
              const u = users[n.userId];
              return (
                <View key={n.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.border + "66" }}>
                  <Pressable onPress={() => router.push(`/u/${n.userId}` as Href)}>
                    <Image source={{ uri: u?.avatar }} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" />
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 13.5, color: t.fg, fontWeight: "700" }} numberOfLines={1}>{u?.name ?? "用户"}</Text>
                    <Text style={{ fontSize: 12.5, color: t.fgMuted, fontWeight: "600", marginTop: 2 }} numberOfLines={1}>
                      {n.type === "like" ? "赞了你的动态" : n.type === "comment" ? `评论：${n.text}` : "关注了你"}
                    </Text>
                    <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginTop: 3 }}>{n.time}</Text>
                  </View>
                  {n.type === "follow" ? (
                    <Pressable
                      onPress={() => toggleFollow(n.userId)}
                      style={{ height: 30, paddingHorizontal: 15, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: u?.isFollowing ? t.surfaceMuted : t.aqua, borderWidth: u?.isFollowing ? 1 : 0, borderColor: t.border }}
                    >
                      <Text style={{ fontWeight: "800", fontSize: 12, color: u?.isFollowing ? t.fgMuted : "#fff" }}>{u?.isFollowing ? "已关注" : "回关"}</Text>
                    </Pressable>
                  ) : (
                    <Image source={{ uri: n.cover }} style={{ width: 44, height: 44, borderRadius: 8 }} contentFit="cover" />
                  )}
                </View>
              );
            })}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
