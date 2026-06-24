import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronLeft, Gift } from "lucide-react-native";

import { shadow, useTokens } from "@/theme/tokens";

const PINK = "#F4A6C4";

const RULES: { cond: string; reward: string }[] = [
  { cond: "秀图满 1 小时 + 8 赞", reward: "赠该套头像福利款" },
  { cond: "秀图满 72 小时 + 1000 浏览 + 100 赞", reward: "福利款 + 单抽等量赠钻" },
  { cond: "秀图满 72 小时 + 5000 浏览 + 500 赞", reward: "福利款 + 五连等量赠钻" },
];

const STEPS = [
  "购买光与水任一带福利款的头像，打好完整水印，秀图清晰展示所购头像。",
  "秀图文案需带「#光与水 #LUMIO原创头像」。",
  "仅在抖音 / 快手 / 小红书 / 朋友圈 / QQ空间 / 微博秀图可领福利图，福利图直接发放到背包。",
  "仅在抖音 / 快手 / 小红书秀图可领活动赠钻，赠钻有效期 30 天，使用规则见钱包。",
  "一条秀图只能领一套头像的福利，多套头像请分别秀图。",
  "一套头像最多领一张福利图 + 五连等量赠钻，不可重复领取。",
  "每周最多领两套头像的活动赠钻，超出请下周再领；福利图每周不限次。",
];

export default function ShowcaseRulesScreen() {
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/mall"))}
              hitSlop={8}
              style={[{ position: "absolute", left: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>秀图福利</Text>
          </View>

          {/* hero */}
          <View style={[{ marginHorizontal: 18, marginTop: 6, borderRadius: 22, overflow: "hidden", backgroundColor: PINK, padding: 18, flexDirection: "row", alignItems: "center", gap: 12 }, shadow(t, "md")]}>
            <Gift size={26} color="#fff" strokeWidth={2.3} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "800", fontSize: 17, color: "#fff" }}>秀图福利赠送规则</Text>
              <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.92)", fontWeight: "600", marginTop: 3 }}>秀出已购头像，领福利图与活动赠钻</Text>
            </View>
          </View>

          {/* 规则表 */}
          <View style={[{ marginHorizontal: 18, marginTop: 16, borderRadius: 18, overflow: "hidden", backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }, shadow(t, "sm")]}>
            <View style={{ flexDirection: "row", backgroundColor: t.surfaceMuted, paddingVertical: 10, paddingHorizontal: 14 }}>
              <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "800", color: t.fgMuted }}>达标条件</Text>
              <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "800", color: t.fgMuted }}>福利</Text>
            </View>
            {RULES.map((r, i) => (
              <View key={r.cond} style={{ flexDirection: "row", paddingVertical: 12, paddingHorizontal: 14, gap: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.border + "66" }}>
                <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "700", color: t.fg, lineHeight: 19 }}>{r.cond}</Text>
                <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "700", color: t.aqua, lineHeight: 19 }}>{r.reward}</Text>
              </View>
            ))}
          </View>

          {/* 参与方式 */}
          <Text style={{ fontWeight: "800", fontSize: 16, color: t.fg, marginHorizontal: 18, marginTop: 20, marginBottom: 8 }}>参与方式</Text>
          <View style={{ marginHorizontal: 18, gap: 11 }}>
            {STEPS.map((s, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 9 }}>
                <View style={{ width: 19, height: 19, borderRadius: 10, backgroundColor: PINK, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: "#fff" }}>{i + 1}</Text>
                </View>
                <Text style={{ flex: 1, fontSize: 13, fontWeight: "500", color: t.fgMuted, lineHeight: 21 }}>{s}</Text>
              </View>
            ))}
          </View>

          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginHorizontal: 18, marginTop: 16, lineHeight: 18 }}>
            *需提供购买者本人秀图的浏览量、点赞量等截图，禁止代领、P图、刷数据、冒领等行为，必要时需提供录屏等证明核实。规则与文案为占位，最终以正式发布为准。
          </Text>
        </SafeAreaView>
      </ScrollView>

      {/* 底部操作 */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 11, backgroundColor: t.surface, borderTopWidth: 1, borderTopColor: t.border, paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 12 }}>
        <Pressable
          onPress={() => router.push("/showcase/records" as Href)}
          style={{ flex: 1, height: 50, borderRadius: 22, borderWidth: 1.5, borderColor: t.border, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ color: t.fg, fontWeight: "800", fontSize: 14 }}>提交记录</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push("/showcase/submit" as Href)}
          style={[{ flex: 1.4, height: 50, borderRadius: 22, backgroundColor: PINK, alignItems: "center", justifyContent: "center" }, shadow(t, "md")]}
        >
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>去领福利 ✦</Text>
        </Pressable>
      </View>
    </View>
  );
}
