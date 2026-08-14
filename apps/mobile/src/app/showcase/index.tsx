import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronLeft, Gift } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";

const RULES: { cond: string; reward: string }[] = [
  { cond: "秀图满 1 小时 + 8 赞", reward: "赠该套头像福利款" },
  {
    cond: "秀图满 72 小时 + 1000 浏览 + 100 赞",
    reward: "福利款 + 单抽等量赠钻",
  },
  {
    cond: "秀图满 72 小时 + 5000 浏览 + 500 赞",
    reward: "福利款 + 五连等量赠钻",
  },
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
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Pressable
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace("/(tabs)/mall")
              }
              hitSlop={8}
              style={{
                position: "absolute",
                left: 22,
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 18,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              秀图福利
            </Text>
          </View>

          {/* hero */}
          <View
            style={[
              {
                height: 216,
                marginHorizontal: 22,
                marginTop: 8,
                overflow: "hidden",
                backgroundColor: "transparent",
              },
              imageCardEdge(23),
            ]}
          >
            <Image
              source={require("../../../assets/gacha/pool-couple-bound.jpg")}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              transition={160}
            />
            <LinearGradient
              colors={imageTitleWashColors}
              locations={[0.56, 0.82, 1]}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
              }}
            />
            <WhiteEdgeWash radius={23} />
            <View
              style={{
                position: "absolute",
                top: 16,
                right: 16,
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: "rgba(255,255,255,0.76)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Gift size={25} color={t.aqua} strokeWidth={2.3} />
            </View>
            <View
              style={{
                position: "absolute",
                left: 20,
                right: 20,
                bottom: 19,
              }}
            >
              <View
                style={[
                  imageTextBubble,
                  { alignSelf: "flex-start", maxWidth: "100%" },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontWeight: "900",
                    fontSize: 23,
                    fontFamily: displayFont,
                    color: imageTitleInk,
                  }}
                >
                  秀图福利赠送规则
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 12,
                    color: imageTitleMuted,
                    fontWeight: "700",
                    marginTop: 4,
                  }}
                >
                  秀出已购头像，领福利图与活动赠钻
                </Text>
              </View>
            </View>
          </View>

          {/* 规则表 */}
          <View
            style={[
              {
                marginHorizontal: 22,
                marginTop: 16,
                overflow: "hidden",
                backgroundColor: "rgba(255,255,255,0.18)",
              },
              softCardEdge(20),
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                backgroundColor: "rgba(255,255,255,0.22)",
                paddingVertical: 10,
                paddingHorizontal: 14,
              }}
            >
              <Text
                style={{
                  flex: 1,
                  fontSize: 12.5,
                  fontWeight: "800",
                  color: t.fgMuted,
                }}
              >
                达标条件
              </Text>
              <Text
                style={{
                  flex: 1,
                  fontSize: 12.5,
                  fontWeight: "800",
                  color: t.fgMuted,
                }}
              >
                福利
              </Text>
            </View>
            {RULES.map((r, i) => (
              <View
                key={r.cond}
                style={{
                  flexDirection: "row",
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  gap: 10,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: "rgba(255,255,255,0.54)",
                }}
              >
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12.5,
                    fontWeight: "700",
                    color: t.fg,
                    lineHeight: 19,
                  }}
                >
                  {r.cond}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12.5,
                    fontWeight: "700",
                    color: t.aqua,
                    lineHeight: 19,
                  }}
                >
                  {r.reward}
                </Text>
              </View>
            ))}
          </View>

          {/* 参与方式 */}
          <View
            style={{
              marginHorizontal: 22,
              marginTop: 20,
              gap: 13,
              paddingVertical: 18,
              borderTopWidth: 1,
              borderBottomWidth: 1,
              borderColor: "rgba(255,255,255,0.62)",
              borderStyle: "dashed",
            }}
          >
            <Text
              style={{
                fontWeight: "900",
                fontSize: 15,
                fontFamily: displayFont,
                color: t.fg,
                letterSpacing: 1,
                marginBottom: 2,
              }}
            >
              参与方式 · HOW TO
            </Text>
            {STEPS.map((s, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 9 }}>
                <View
                  style={{
                    width: 21,
                    height: 21,
                    borderRadius: 11,
                    backgroundColor: "rgba(255,255,255,0.66)",
                    alignItems: "center",
                    justifyContent: "center",
                    marginTop: 1,
                  }}
                >
                  <Text
                    style={{ fontSize: 11, fontWeight: "900", color: t.aqua }}
                  >
                    {i + 1}
                  </Text>
                </View>
                <Text
                  style={{
                    flex: 1,
                    fontSize: 13,
                    fontWeight: "500",
                    color: t.fgMuted,
                    lineHeight: 21,
                  }}
                >
                  {s}
                </Text>
              </View>
            ))}
          </View>

          <Text
            style={{
              fontSize: 11,
              color: t.fgMuted,
              fontWeight: "600",
              marginHorizontal: 22,
              marginTop: 16,
              lineHeight: 18,
            }}
          >
            *需提供购买者本人秀图的浏览量、点赞量等截图，禁止代领、P图、刷数据、冒领等行为，必要时需提供录屏等证明核实。规则与文案为占位，最终以正式发布为准。
          </Text>
        </SafeAreaView>
      </ScrollView>

      {/* 底部操作 */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          flexDirection: "row",
          gap: 11,
          backgroundColor: t.bg,
          paddingHorizontal: 22,
          paddingTop: 12,
          paddingBottom: insets.bottom + 12,
        }}
      >
        <Pressable
          onPress={() => router.push("/showcase/records" as Href)}
          style={{
            flex: 1,
            height: 50,
            borderRadius: 16,
            backgroundColor: "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: t.fg, fontWeight: "800", fontSize: 14 }}>
            提交记录
          </Text>
        </Pressable>
        <Pressable
          onPress={() => router.push("/showcase/submit" as Href)}
          style={[
            {
              flex: 1.4,
              height: 50,
              backgroundColor: t.fg,
              alignItems: "center",
              justifyContent: "center",
            },
            softCardEdge(16),
          ]}
        >
          <Text style={{ color: t.bg, fontWeight: "800", fontSize: 15 }}>
            去领福利 ✦
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
