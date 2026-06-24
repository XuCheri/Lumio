import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { useShowcase, showcaseChannelLabel, showcaseStatusLabel, type ShowcaseStatus } from "@/store/showcase";
import { shadow, useTokens } from "@/theme/tokens";

const PINK = "#F4A6C4";

function statusStyle(s: ShowcaseStatus, t: ReturnType<typeof useTokens>) {
  if (s === "approved") return { bg: t.positive + "1F", fg: t.positive };
  if (s === "rejected") return { bg: t.danger + "1F", fg: t.danger };
  return { bg: t.gold + "22", fg: "#A8741A" };
}

export default function ShowcaseRecordsScreen() {
  const t = useTokens();
  const router = useRouter();
  const submissions = useShowcase((s) => s.submissions);

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          <View style={{ height: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 14 }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/showcase" as Href))}
              hitSlop={8}
              style={[{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text style={{ flex: 1, textAlign: "center", fontWeight: "800", fontSize: 18, color: t.fg, marginRight: 38 }}>提交记录</Text>
          </View>

          {submissions.length === 0 ? (
            <View style={{ padding: 48, alignItems: "center", gap: 10, marginTop: 40 }}>
              <Text style={{ fontSize: 34 }}>📭</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted, textAlign: "center" }}>还没有提交记录，去秀图领福利吧～</Text>
              <Pressable onPress={() => router.replace("/showcase/submit" as Href)} style={{ marginTop: 6, height: 42, paddingHorizontal: 22, borderRadius: 21, backgroundColor: PINK, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>去领福利</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 18, paddingTop: 6, gap: 12 }}>
              {submissions.map((sub) => {
                const st = statusStyle(sub.status, t);
                return (
                  <View key={sub.id} style={[{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 18, padding: 14, gap: 8 }, shadow(t, "sm")]}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: 14, fontWeight: "800", color: t.fg }}>头像编号 {sub.avatarNo}</Text>
                      <View style={{ backgroundColor: st.bg, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 }}>
                        <Text style={{ fontSize: 11.5, fontWeight: "800", color: st.fg }}>{showcaseStatusLabel[sub.status]}</Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ backgroundColor: PINK + "1F", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 }}>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: PINK }}>{showcaseChannelLabel[sub.channel]}</Text>
                      </View>
                      <Text style={{ fontSize: 11.5, color: t.fgMuted, fontWeight: "600" }}>截图 {sub.shots} 张 · {sub.createdAt}</Text>
                    </View>
                    <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "600" }} numberOfLines={1}>链接：{sub.link}</Text>
                    <Text style={{ fontSize: 12, color: t.aqua, fontWeight: "700" }}>{sub.reward}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
