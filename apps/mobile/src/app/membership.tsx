import { useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View, Platform } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, ChevronLeft, Crown } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { useAccountAccess, useMembershipStatus } from "@/hooks/use-account";
import { api } from "@/lib/api";
import { useMembership } from "@/store/membership";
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
import {
  membershipPerks,
  membershipPlans,
  membershipTierLabel,
  paidTiers,
  type PaidTier,
} from "@lumio/shared";

const INK = "#091116";

export default function MembershipScreen() {
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const membership = useMembershipStatus();
  const { isRealApi } = useAccountAccess();
  const subscribeLocal = useMembership((s) => s.subscribe);
  const tier = membership.tier;
  const expiresAt = membership.expiresAt
    ? membership.expiresAt.slice(0, 10)
    : null;

  const [selected, setSelected] = useState<PaidTier>("quarterly");
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const plan = membershipPlans[selected];

  async function onSubscribe() {
    if (isRealApi) {
      try {
        const channel = Platform.OS === "ios" ? "apple_iap" : "wechat_pay";
        const status = await api.getCommerceStatus();
        const row = status.channels.find((item) => item.channel === channel);
        if (row?.ready) {
          const order = await api.createOrder(`membership_${selected}`, channel);
          setToast(
            `订单已创建（${order.orderId}）。请在真机完成 ${channel === "apple_iap" ? "App Store" : "微信"} 支付后回传票据。`,
          );
        } else {
          const missing = row?.missing.length
            ? `缺少 ${row.missing.join("、")}`
            : "支付渠道凭证未配置";
          setToast(`${missing}。认证通过后写入环境变量即可开通。`);
        }
      } catch (error) {
        setToast((error as Error).message || "支付渠道未就绪");
      }
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(""), 3200);
      return;
    }
    subscribeLocal(selected);
    setToast(`已开通${plan.label} · 赠 ${plan.signupBonusDiamonds} 钻`);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 126 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              width: "100%",
              maxWidth: 820,
              alignSelf: "center",
              paddingHorizontal: 22,
            }}
          >
            <View
              style={{
                height: 54,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Pressable
                onPress={() =>
                  router.canGoBack()
                    ? router.back()
                    : router.replace("/(tabs)/profile")
                }
                hitSlop={10}
                style={{
                  position: "absolute",
                  left: 0,
                  width: 38,
                  height: 38,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ChevronLeft size={22} color={t.fg} strokeWidth={2.2} />
              </Pressable>
              <Text
                style={{
                  fontWeight: "800",
                  fontSize: 18,
                  fontFamily: displayFont,
                  color: t.fg,
                }}
              >
                会员中心
              </Text>
            </View>

            <View
              style={[
                {
                  marginTop: 8,
                  height: 220,
                  overflow: "hidden",
                  backgroundColor: "rgba(255,255,255,0.16)",
                },
                imageCardEdge(24),
              ]}
            >
              <Image
                source={require("../../assets/gacha/pool-daily-free.jpg")}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
                transition={180}
              />
              <LinearGradient
                colors={imageTitleWashColors}
                locations={[0.56, 0.8, 1]}
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  padding: 20,
                  justifyContent: "space-between",
                }}
              >
                <WhiteEdgeWash radius={24} />
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "flex-end",
                  }}
                >
                  <Crown
                    size={21}
                    color="#F7D878"
                    fill="#F7D878"
                    strokeWidth={1.8}
                  />
                </View>
                <View
                  style={[
                    imageTextBubble,
                    { alignSelf: "flex-start", maxWidth: "100%" },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: imageTitleInk,
                      fontSize: 25,
                      fontWeight: "900",
                      fontFamily: displayFont,
                      marginTop: 3,
                    }}
                  >
                    {membershipTierLabel[tier]}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: imageTitleMuted,
                      fontSize: 11.5,
                      fontWeight: "600",
                      marginTop: 6,
                      lineHeight: 17,
                      maxWidth: 560,
                    }}
                  >
                    {tier === "none"
                      ? "每日免费扭蛋、每月水印与流量券，以及专属抽卡折扣"
                      : `有效期至 ${expiresAt} · 续费可叠加时长`}
                  </Text>
                </View>
              </LinearGradient>
            </View>

            <View
              style={{
                marginTop: 22,
                marginBottom: 10,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 2,
              }}
            >
              <Text
                style={{
                  fontWeight: "900",
                  fontSize: 13,
                  fontFamily: displayFont,
                  color: t.fg,
                  letterSpacing: 0.4,
                }}
              >
                选择方案
              </Text>
              <Text
                style={{
                  fontSize: 9.5,
                  fontWeight: "800",
                  color: t.fgMuted,
                  letterSpacing: 1.2,
                }}
              >
                MEMBERSHIP PLAN
              </Text>
            </View>

            <View style={{ flexDirection: "row", gap: 9 }}>
              {paidTiers.map((tk) => {
                const current = membershipPlans[tk];
                const active = tk === selected;
                return (
                  <Pressable
                    key={tk}
                    onPress={() => setSelected(tk)}
                    style={({ pressed }) => ({
                      flex: 1,
                      height: 126,
                      paddingHorizontal: 8,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: active
                        ? "rgba(9,17,22,0.92)"
                        : "rgba(255,255,255,0.30)",
                      opacity: pressed ? 0.72 : 1,
                      ...softCardEdge(18),
                    })}
                  >
                    {tk === "annual" ? (
                      <Text
                        style={{
                          position: "absolute",
                          top: 10,
                          fontSize: 8.5,
                          fontWeight: "900",
                          color: active ? "#F7D878" : t.gold,
                          letterSpacing: 1,
                        }}
                      >
                        BEST VALUE
                      </Text>
                    ) : null}
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "800",
                        color: active ? "rgba(255,255,255,0.7)" : t.fgMuted,
                      }}
                    >
                      {current.label}
                    </Text>
                    <Text
                      style={{
                        fontSize: 22,
                        fontWeight: "900",
                        color: active ? "#fff" : t.fg,
                        marginTop: 5,
                      }}
                    >
                      ¥{current.priceCny}
                    </Text>
                    <Text
                      style={{
                        fontSize: 9.5,
                        color: active ? "rgba(255,255,255,0.58)" : t.fgMuted,
                        fontWeight: "700",
                        marginTop: 5,
                        textAlign: "center",
                      }}
                    >
                      每日免费 {current.dailyFreeDraws} 次
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[
                {
                  marginTop: 18,
                  overflow: "hidden",
                  backgroundColor: "rgba(255,255,255,0.28)",
                },
                softCardEdge(21),
              ]}
            >
              <View
                style={{
                  flexDirection: "row",
                  backgroundColor: "rgba(255,255,255,0.20)",
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                }}
              >
                <Text
                  style={{
                    flex: 1.4,
                    fontSize: 12,
                    fontWeight: "900",
                    fontFamily: displayFont,
                    color: t.fg,
                  }}
                >
                  会员权益
                </Text>
                {paidTiers.map((tk) => (
                  <Text
                    key={tk}
                    style={{
                      flex: 1,
                      fontSize: 11,
                      fontWeight: "800",
                      color: tk === selected ? t.aqua : t.fgMuted,
                      textAlign: "center",
                    }}
                  >
                    {membershipPlans[tk].label.replace("会员", "")}
                  </Text>
                ))}
              </View>
              {membershipPerks.map((perk, index) => (
                <View
                  key={perk.key}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 12,
                    paddingHorizontal: 14,
                    borderTopWidth: index === 0 ? 0 : 0.6,
                    borderTopColor: "rgba(255,255,255,0.48)",
                  }}
                >
                  <Text
                    style={{
                      flex: 1.4,
                      fontSize: 12,
                      fontWeight: "700",
                      color: t.fg,
                    }}
                  >
                    {perk.label}
                  </Text>
                  {paidTiers.map((tk) => (
                    <Text
                      key={tk}
                      style={{
                        flex: 1,
                        fontSize: 11.5,
                        fontWeight: tk === selected ? "900" : "600",
                        color: tk === selected ? t.aqua : t.fgMuted,
                        textAlign: "center",
                      }}
                    >
                      {perk.value(membershipPlans[tk])}
                    </Text>
                  ))}
                </View>
              ))}
            </View>

            <Text
              style={{
                marginTop: 14,
                paddingHorizontal: 5,
                fontSize: 10.5,
                color: t.fgMuted,
                fontWeight: "600",
                lineHeight: 18,
              }}
            >
              免费扭蛋每日按档位发放、次日重置。每月水印/流量券及折扣随会员有效期生效；当前为预览权益。
              {isRealApi ? " 订阅支付尚未接入，开通不会发钻。" : ""}
            </Text>
          </View>
        </SafeAreaView>
      </ScrollView>

      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "#F7FBFD",
          paddingHorizontal: 22,
          paddingTop: 12,
          paddingBottom: insets.bottom + 12,
        }}
      >
        <View style={{ width: "100%", maxWidth: 788, alignSelf: "center" }}>
          <Pressable
            onPress={() => void onSubscribe()}
            style={({ pressed }) => ({
              height: 52,
              backgroundColor: INK,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              opacity: pressed ? 0.76 : 1,
              ...softCardEdge(18),
            })}
          >
            <Check size={18} color="#fff" strokeWidth={2.6} />
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
              {tier === selected
                ? "续费"
                : tier === "none"
                  ? "立即开通"
                  : "升级 / 切换"}{" "}
              {plan.label} · ¥{plan.priceCny}
            </Text>
          </Pressable>
        </View>
      </View>

      {toast ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: insets.bottom + 88,
            left: 0,
            right: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              backgroundColor: "rgba(9,17,22,0.92)",
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 18,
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
