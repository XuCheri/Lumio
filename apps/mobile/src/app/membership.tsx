import { useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, ChevronLeft, Crown } from "lucide-react-native";

import { useMembership } from "@/store/membership";
import { LinearGradient } from "expo-linear-gradient";

import { gradients, shadow, useTokens } from "@/theme/tokens";
import { membershipPerks, membershipPlans, membershipTierLabel, paidTiers, type PaidTier } from "@lumio/shared";

export default function MembershipScreen() {
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tier = useMembership((s) => s.tier);
  const expiresAt = useMembership((s) => s.expiresAt);
  const subscribe = useMembership((s) => s.subscribe);

  const [selected, setSelected] = useState<PaidTier>("quarterly");
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const plan = membershipPlans[selected];

  function onSubscribe() {
    subscribe(selected);
    setToast(`已开通${plan.label} · 赠 ${plan.signupBonusDiamonds} 钻`);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          {/* 导航 */}
          <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))}
              hitSlop={8}
              style={[{ position: "absolute", left: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>会员中心</Text>
          </View>

          {/* 状态 hero */}
          <View style={[{ marginHorizontal: 18, marginTop: 6, borderRadius: 24, overflow: "hidden", backgroundColor: t.violet, padding: 20 }, shadow(t, "md")]}>
            <View style={{ position: "absolute", width: 130, height: 130, borderRadius: 65, backgroundColor: "rgba(255,255,255,0.16)", top: -34, right: 20 }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Crown size={22} color={t.gold} strokeWidth={2.3} fill={t.gold} />
              <Text style={{ fontWeight: "800", fontSize: 19, color: "#fff" }}>{membershipTierLabel[tier]}</Text>
            </View>
            <Text style={{ fontSize: 12.5, color: "rgba(255,255,255,0.92)", fontWeight: "600", marginTop: 8 }}>
              {tier === "none" ? "开通会员，解锁每日免费扭蛋 + 每月水印/流量券 + 抽卡折扣" : `有效期至 ${expiresAt} · 续费可叠加时长`}
            </Text>
          </View>

          {/* 档位卡 */}
          <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 18, marginTop: 16 }}>
            {paidTiers.map((tk) => {
              const p = membershipPlans[tk];
              const on = tk === selected;
              const best = tk === "annual";
              return (
                <Pressable
                  key={tk}
                  onPress={() => setSelected(tk)}
                  style={[
                    { flex: 1, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 8, alignItems: "center", backgroundColor: on ? t.aqua + "12" : t.surface, borderWidth: on ? 2 : 1, borderColor: on ? t.aqua : t.border },
                    on ? null : shadow(t, "sm"),
                  ]}
                >
                  {best ? (
                    <View style={{ position: "absolute", top: -9, backgroundColor: t.gold, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 }}>
                      <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>超值</Text>
                    </View>
                  ) : null}
                  <Text style={{ fontSize: 13, fontWeight: "800", color: on ? t.aqua : t.fg }}>{p.label}</Text>
                  <Text style={{ fontSize: 22, fontWeight: "800", color: on ? t.aqua : t.fg, marginTop: 6 }}>
                    ¥{p.priceCny}
                  </Text>
                  <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "600", marginTop: 2 }}>每日免费 {p.dailyFreeDraws} 次</Text>
                </Pressable>
              );
            })}
          </View>

          {/* 福利对比表 */}
          <View style={[{ marginHorizontal: 18, marginTop: 16, borderRadius: 18, overflow: "hidden", backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }, shadow(t, "sm")]}>
            {/* 表头 */}
            <View style={{ flexDirection: "row", backgroundColor: t.surfaceMuted, paddingVertical: 10, paddingHorizontal: 12 }}>
              <Text style={{ flex: 1.4, fontSize: 12, fontWeight: "800", color: t.fgMuted }}>会员权益</Text>
              {paidTiers.map((tk) => (
                <Text key={tk} style={{ flex: 1, fontSize: 11.5, fontWeight: "800", color: tk === selected ? t.aqua : t.fgMuted, textAlign: "center" }}>
                  {membershipPlans[tk].label.replace("会员", "")}
                </Text>
              ))}
            </View>
            {membershipPerks.map((perk, i) => (
              <View key={perk.key} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 11, paddingHorizontal: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.border + "66" }}>
                <Text style={{ flex: 1.4, fontSize: 12.5, fontWeight: "700", color: t.fg }}>{perk.label}</Text>
                {paidTiers.map((tk) => (
                  <Text key={tk} style={{ flex: 1, fontSize: 12, fontWeight: tk === selected ? "800" : "600", color: tk === selected ? t.aqua : t.fgMuted, textAlign: "center" }}>
                    {perk.value(membershipPlans[tk])}
                  </Text>
                ))}
              </View>
            ))}
          </View>

          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginHorizontal: 18, marginTop: 12, lineHeight: 18 }}>
            · 免费扭蛋为会员专属权益，每日按档位发放、次日重置。{"\n"}· 每月水印/流量券、抽卡与水印折扣随会员有效期生效。{"\n"}· 当前为占位价格与权益，最终以正式发布为准。
          </Text>
        </SafeAreaView>
      </ScrollView>

      {/* 底部开通栏 */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: t.surface, borderTopWidth: 1, borderTopColor: t.border, paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 12 }}>
        <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: 22 }, shadow(t, "md")]}>
          <Pressable onPress={onSubscribe} style={{ height: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <Check size={18} color="#6b4a10" strokeWidth={2.6} />
            <Text style={{ color: "#6b4a10", fontWeight: "900", fontSize: 16 }}>
              {tier === selected ? "续费" : tier === "none" ? "立即开通" : "升级 / 切换"} {plan.label} · ¥{plan.priceCny}
            </Text>
          </Pressable>
        </LinearGradient>
      </View>

      {toast ? (
        <View style={{ position: "absolute", bottom: insets.bottom + 90, left: 0, right: 0, alignItems: "center" }}>
          <View style={{ backgroundColor: "rgba(22,36,63,0.92)", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 16 }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{toast}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
