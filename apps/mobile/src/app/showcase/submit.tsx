import { useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import {
  useShowcase,
  showcaseChannelLabel,
  type ShowcaseChannel,
} from "@/store/showcase";
import {
  displayFont,
  imageCardEdge,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
const CHANNELS: ShowcaseChannel[] = [
  "kuaishou",
  "douyin",
  "xiaohongshu",
  "other",
];
const MAX_SHOTS = 5;
const SHOT_PREVIEWS = [
  require("../../../assets/gacha/prize-01.jpg"),
  require("../../../assets/gacha/prize-03.jpg"),
  require("../../../assets/gacha/prize-05.jpg"),
  require("../../../assets/gacha/related-02.jpg"),
  require("../../../assets/gacha/gift-03.jpg"),
] as const;

export default function ShowcaseSubmitScreen() {
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const submit = useShowcase((s) => s.submit);

  const [avatarNo, setAvatarNo] = useState("");
  const [channel, setChannel] = useState<ShowcaseChannel>("kuaishou");
  const [link, setLink] = useState("");
  const [shots, setShots] = useState(0);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(m: string) {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2000);
  }

  function onSubmit() {
    if (!avatarNo.trim()) return showToast("请输入头像编号");
    if (!link.trim()) return showToast("请粘贴秀图链接");
    if (shots <= 0) return showToast("请上传秀图截图");
    submit({ avatarNo: avatarNo.trim(), channel, link: link.trim(), shots });
    router.replace("/showcase/records" as Href);
  }

  const inputStyle = {
    backgroundColor: "rgba(255,255,255,0.28)",
    paddingHorizontal: 17,
    paddingVertical: 13,
    fontSize: 14,
    color: t.fg,
    fontWeight: "600" as const,
    ...softCardEdge(16),
  };
  const star = <Text style={{ color: t.danger }}>*</Text>;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 142 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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
              秀图领福利
            </Text>
          </View>

          <View
            style={{
              marginHorizontal: 22,
              gap: 22,
              marginTop: 12,
            }}
          >
            {/* 头像编号 */}
            <View style={{ gap: 8 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: "800",
                    fontFamily: displayFont,
                    color: t.fg,
                  }}
                >
                  {star} 头像编号
                </Text>
                <Pressable
                  onPress={() => setHelp(true)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: t.fgMuted,
                      fontWeight: "700",
                    }}
                  >
                    编号获取方法
                  </Text>
                  <ChevronRight size={14} color={t.fgMuted} strokeWidth={2.2} />
                </Pressable>
              </View>
              <TextInput
                value={avatarNo}
                onChangeText={setAvatarNo}
                placeholder="请输入头像编号"
                placeholderTextColor={t.fgMuted}
                style={inputStyle}
              />
            </View>

            {/* 渠道 */}
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  fontFamily: displayFont,
                  color: t.fg,
                }}
              >
                {star} 选择秀图渠道
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {CHANNELS.map((ch) => {
                  const on = ch === channel;
                  return (
                    <Pressable
                      key={ch}
                      onPress={() => setChannel(ch)}
                      style={{
                        flex: 1,
                        height: 42,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: on
                          ? "rgba(255,255,255,0.58)"
                          : "rgba(255,255,255,0.16)",
                        ...softCardEdge(14),
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "800",
                          color: on ? t.aqua : t.fgMuted,
                        }}
                      >
                        {showcaseChannelLabel[ch]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 秀图链接 */}
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  fontFamily: displayFont,
                  color: t.fg,
                }}
              >
                {star} 秀图链接
              </Text>
              <TextInput
                value={link}
                onChangeText={setLink}
                placeholder="请粘贴秀图链接"
                placeholderTextColor={t.fgMuted}
                autoCapitalize="none"
                style={inputStyle}
              />
              <Text
                style={{
                  fontSize: 11.5,
                  color: t.fgMuted,
                  fontWeight: "600",
                  lineHeight: 18,
                }}
              >
                审核完成前请确保链接有效、不要删除或设为私密；一条秀图链接只能领一套头像福利。
              </Text>
            </View>

            {/* 上传截图 */}
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  fontFamily: displayFont,
                  color: t.fg,
                }}
              >
                {star} 上传秀图截图
              </Text>
              <Text
                style={{ fontSize: 11.5, color: t.fgMuted, fontWeight: "600" }}
              >
                截图中需包含：秀图头像、文案、发布时间、点赞量、浏览量
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {Array.from({ length: shots }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      {
                        width: "30.5%",
                        aspectRatio: 1,
                        overflow: "hidden",
                        backgroundColor: "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      },
                      imageCardEdge(16),
                    ]}
                  >
                    <Image
                      source={SHOT_PREVIEWS[i % SHOT_PREVIEWS.length]}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                      transition={120}
                    />
                    <LinearGradient
                      colors={imageTitleWashColors}
                      locations={[0, 0.68, 1]}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        height: "50%",
                      }}
                    />
                    <WhiteEdgeWash radius={16} />
                    <Pressable
                      onPress={() => setShots((n) => n - 1)}
                      hitSlop={6}
                      style={{
                        position: "absolute",
                        top: 6,
                        right: 6,
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        backgroundColor: "rgba(22,36,63,0.8)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <X size={12} color="#fff" strokeWidth={2.6} />
                    </Pressable>
                    <View
                      style={{
                        position: "absolute",
                        left: 10,
                        bottom: 8,
                      }}
                    >
                      <View style={imageTextBubbleCompact}>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 11,
                            color: imageTitleInk,
                            fontWeight: "800",
                          }}
                        >
                          截图 {String(i + 1).padStart(2, "0")}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
                {shots < MAX_SHOTS ? (
                  <Pressable
                    onPress={() => setShots((n) => Math.min(MAX_SHOTS, n + 1))}
                    style={{
                      width: "30.5%",
                      aspectRatio: 1,
                      backgroundColor: "rgba(255,255,255,0.14)",
                      borderStyle: "dashed",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 3,
                      ...softCardEdge(16),
                    }}
                  >
                    <Plus size={20} color={t.fgMuted} strokeWidth={2.3} />
                    <Text
                      style={{
                        fontSize: 10,
                        color: t.fgMuted,
                        fontWeight: "700",
                      }}
                    >
                      上传(最多5张)
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>

      {/* 提交 */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: t.bg,
          paddingHorizontal: 22,
          paddingTop: 12,
          paddingBottom: insets.bottom + 12,
        }}
      >
        <Pressable
          onPress={onSubmit}
          style={[
            {
              height: 52,
              backgroundColor: t.fg,
              alignItems: "center",
              justifyContent: "center",
            },
            softCardEdge(18),
          ]}
        >
          <Text style={{ color: t.bg, fontWeight: "800", fontSize: 16 }}>
            提交申请
          </Text>
        </Pressable>
        <Text
          style={{
            textAlign: "center",
            fontSize: 11,
            color: t.fgMuted,
            fontWeight: "600",
            marginTop: 8,
          }}
        >
          提交后可在「提交记录」查看审核进度
        </Text>
      </View>

      {/* 编号获取方法弹窗 */}
      {help ? (
        <Pressable
          onPress={() => setHelp(false)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(18,46,60,0.34)",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 28,
            zIndex: 50,
          }}
        >
          <View
            style={[
              {
                width: "100%",
                maxWidth: 360,
                backgroundColor: t.surface,
                padding: 24,
                alignItems: "center",
                gap: 14,
              },
              softCardEdge(23),
            ]}
          >
            <Text
              style={{
                fontSize: 17,
                fontWeight: "800",
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              头像编号获取方法
            </Text>
            <Text
              style={{
                fontSize: 13,
                color: t.fgMuted,
                fontWeight: "600",
                textAlign: "center",
                lineHeight: 21,
              }}
            >
              获取方法请见：「我的背包」内，每件藏品下方的「头像编号 / 溯源
              ID」即可复制。
            </Text>
            <Pressable
              onPress={() => setHelp(false)}
              style={{
                alignSelf: "stretch",
                height: 48,
                backgroundColor: t.fg,
                alignItems: "center",
                justifyContent: "center",
                marginTop: 4,
                ...softCardEdge(16),
              }}
            >
              <Text style={{ color: t.bg, fontWeight: "800", fontSize: 14 }}>
                我知道了
              </Text>
            </Pressable>
          </View>
        </Pressable>
      ) : null}

      {toast ? (
        <View
          style={{
            position: "absolute",
            bottom: insets.bottom + 96,
            left: 0,
            right: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              backgroundColor: "rgba(22,36,63,0.92)",
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 16,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
              {toast}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
