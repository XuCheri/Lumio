import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import {
  useShowcase,
  showcaseChannelLabel,
  showcaseStatusLabel,
  type ShowcaseStatus,
} from "@/store/showcase";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

const RECORD_COVERS = [
  require("../../../assets/gacha/pool-tidelight.jpg"),
  require("../../../assets/gacha/pool-couple-bound.jpg"),
  require("../../../assets/gacha/pool-nightcafe.jpg"),
] as const;

function statusStyle(s: ShowcaseStatus, t: ReturnType<typeof useTokens>) {
  if (s === "approved") return { bg: t.positive + "1F", fg: t.positive };
  if (s === "rejected") return { bg: t.danger + "1F", fg: t.danger };
  return { bg: t.gold + "22", fg: t.warn };
}

export default function ShowcaseRecordsScreen() {
  const t = useTokens();
  const router = useRouter();
  const submissions = useShowcase((s) => s.submissions);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              height: 48,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 22,
            }}
          >
            <Pressable
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace("/showcase" as Href)
              }
              hitSlop={8}
              style={{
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
                flex: 1,
                textAlign: "center",
                fontWeight: "800",
                fontSize: 18,
                fontFamily: displayFont,
                color: t.fg,
                marginRight: 38,
              }}
            >
              提交记录
            </Text>
          </View>

          {submissions.length === 0 ? (
            <Pressable
              onPress={() => router.replace("/showcase/submit" as Href)}
              style={({ pressed }) => ({
                height: 232,
                marginHorizontal: 22,
                marginTop: 28,
                overflow: "hidden",
                opacity: pressed ? 0.9 : 1,
                ...softCardEdge(23),
              })}
            >
              <Image
                source={RECORD_COVERS[0]}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
              />
              <LinearGradient
                colors={["rgba(9,17,22,0.02)", "rgba(9,17,22,0.78)"]}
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
                  left: 20,
                  right: 20,
                  bottom: 20,
                  gap: 5,
                }}
              >
                <Text
                  style={{
                    fontSize: 23,
                    fontWeight: "900",
                    fontFamily: displayFont,
                    color: "#fff",
                  }}
                >
                  还没有秀图记录
                </Text>
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "700",
                    color: "rgba(255,255,255,0.78)",
                  }}
                >
                  秀出已购头像，领取福利图与活动赠钻
                </Text>
                <Text
                  style={{
                    marginTop: 6,
                    fontSize: 13,
                    fontWeight: "900",
                    color: "#fff",
                  }}
                >
                  开始秀图 →
                </Text>
              </View>
            </Pressable>
          ) : (
            <View style={{ paddingHorizontal: 22, paddingTop: 6, gap: 12 }}>
              {submissions.map((sub, index) => {
                const st = statusStyle(sub.status, t);
                return (
                  <View
                    key={sub.id}
                    style={[
                      {
                        aspectRatio: 1.72,
                        overflow: "hidden",
                        backgroundColor: "transparent",
                      },
                      softCardEdge(21),
                    ]}
                  >
                    <Image
                      source={RECORD_COVERS[index % RECORD_COVERS.length]}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                    <LinearGradient
                      colors={["rgba(9,17,22,0.05)", "rgba(9,17,22,0.82)"]}
                      locations={[0.26, 1]}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: 0,
                        bottom: 0,
                      }}
                    />
                    <WhiteEdgeWash radius={21} />
                    <View
                      style={{
                        position: "absolute",
                        left: 16,
                        right: 16,
                        top: 14,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "900",
                          color: "#fff",
                        }}
                      >
                        头像编号 {sub.avatarNo}
                      </Text>
                      <View
                        style={{
                          backgroundColor: "rgba(255,255,255,0.82)",
                          paddingHorizontal: 10,
                          paddingVertical: 3,
                          borderRadius: 10,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "800",
                            color: st.fg,
                          }}
                        >
                          {showcaseStatusLabel[sub.status]}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={{
                        position: "absolute",
                        left: 16,
                        right: 16,
                        bottom: 15,
                        gap: 5,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          color: "rgba(255,255,255,0.76)",
                          fontWeight: "800",
                          letterSpacing: 0.6,
                        }}
                      >
                        {showcaseChannelLabel[sub.channel]} · 截图 {sub.shots}{" "}
                        张 · {sub.createdAt}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 13,
                          color: "#fff",
                          fontWeight: "800",
                        }}
                      >
                        {sub.reward}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 10.5,
                          color: "rgba(255,255,255,0.58)",
                          fontWeight: "600",
                        }}
                      >
                        {sub.link}
                      </Text>
                    </View>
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
