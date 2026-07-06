import { useState } from "react";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import {
  BadgeCheck,
  ChevronRight,
  Crown,
  Gem,
  History,
  LogOut,
  Settings,
  ShieldCheck,
  Star,
  Ticket,
  UserRound,
} from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { FloatingService } from "@/components/floating-bag";
import { RechargeSheet } from "@/components/recharge-sheet";
import { Card, IconButton, Pill, Screen, ScreenHeader, SectionHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuthGuard } from "@/lib/auth-guard";
import { useBond } from "@/store/bond";
import { useGacha } from "@/store/gacha";
import { useMembership } from "@/store/membership";
import { useSession } from "@/store/session";
import { useTokens } from "@/theme/tokens";
import { membershipTierLabel, relationshipLabel } from "@lumio/shared";


export default function ProfileScreen() {
  const t = useTokens();
  const router = useRouter();
  const { isAuthed, user, logout } = useSession();
  const guard = useAuthGuard();
  const wallet = useGacha((s) => s.wallet);
  const [recharge, setRecharge] = useState(false);
  const memberTier = useMembership((s) => s.tier);
  const isMember = memberTier !== "none";
  const freeLeft = useMembership((s) => s.freeDrawsLeft());
  const dailyTotal = useMembership((s) => s.dailyFreeTotal());
  const bond = useBond();
  const { data: ents } = useQuery({ queryKey: ["entitlements"], queryFn: api.getEntitlements });

  return (
    <View className="flex-1">
      <Screen scene="tide">
      <ScreenHeader
        kicker="LUMIO"
        title="个人中心"
        right={
          <IconButton onPress={() => guard({ to: "/settings" })}>
            <Settings color={t.fg} size={19} strokeWidth={2.2} />
          </IconButton>
        }
      />

      {/* 资料卡 / 登录入口 */}
      {isAuthed ? (
        <Card className="flex-row items-center p-4">
          <Pressable onPress={() => router.push("/u/u-me" as Href)} className="flex-row items-center active:opacity-80" style={{ flex: 1 }}>
            <View className="h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-warm">
              {user?.avatarUrl ? (
                <Image source={{ uri: user.avatarUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              ) : (
                <UserRound color="#FFFFFF" size={28} strokeWidth={2.3} />
              )}
            </View>
            <View className="ml-3" style={{ flex: 1 }}>
              <View className="flex-row items-center" style={{ gap: 8 }}>
                <Text className="text-[17px] font-black text-fg">{user?.nickname ?? "Lumio 用户"}</Text>
                <Pill tone="aqua">Lv.{user?.level ?? 1}</Pill>
              </View>
              <Text className="mt-0.5 text-[12px] font-bold text-fg-muted">已购 32 件 · 关注 18 位 · 收藏 48</Text>
            </View>
          </Pressable>
          <Pressable onPress={logout} hitSlop={8} className="p-1 active:opacity-70">
            <LogOut color={t.fgMuted} size={20} strokeWidth={2.2} />
          </Pressable>
        </Card>
      ) : (
        <Pressable onPress={() => router.push("/login")} className="active:opacity-90">
          <Card className="flex-row items-center p-4">
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-aqua/15">
              <UserRound color={t.aqua} size={28} strokeWidth={2.3} />
            </View>
            <View className="ml-3" style={{ flex: 1 }}>
              <Text className="text-[17px] font-black text-fg">登录 / 注册</Text>
              <Text className="mt-0.5 text-[12px] font-bold text-fg-muted">登录后可抽卡、下单、解锁绑定与溯源</Text>
            </View>
            <ChevronRight color={t.fgMuted} size={20} strokeWidth={2.4} />
          </Card>
        </Pressable>
      )}

      {/* 会员卡 */}
      <Pressable onPress={() => router.push("/membership" as Href)} className="active:opacity-90">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#3A3357", borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14 }}>
          <Crown size={22} color={t.gold} strokeWidth={2.3} fill={t.gold} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "800", fontSize: 15, color: "#fff" }}>{isMember ? membershipTierLabel[memberTier] : "开通会员"}</Text>
            <Text style={{ fontSize: 11.5, color: "rgba(255,255,255,0.85)", fontWeight: "600", marginTop: 2 }}>
              {isMember ? `今日免费扭蛋剩余 ${freeLeft}/${dailyTotal} 次` : "每日免费扭蛋 · 每月水印/流量券 · 抽卡折扣"}
            </Text>
          </View>
          <View style={{ height: 30, paddingHorizontal: 14, borderRadius: 15, backgroundColor: t.gold, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12.5 }}>{isMember ? "续费" : "去开通"}</Text>
          </View>
        </View>
      </Pressable>

      {/* 情侣/闺蜜绑定 —— 差异化核心 */}
      {bond.status === "bonded" ? (
        <Card className="overflow-hidden">
          <View className="flex-row items-center bg-warm/12 p-4" style={{ gap: 12 }}>
            <Image source={{ uri: bond.partnerAvatar }} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <View className="flex-row items-center" style={{ gap: 6 }}>
                <Text className="text-[15px] font-black text-fg">{bond.type ? relationshipLabel[bond.type] : ""}绑定 · {bond.partnerName}</Text>
                <BadgeCheck color={t.warm} size={16} strokeWidth={2.4} />
              </View>
              <Text className="text-[12px] font-bold text-fg-muted">纪念日 {bond.anniversary} · 已解锁绑定专属池</Text>
            </View>
            <Pressable onPress={() => router.push("/pool/pool-couple-bound" as Href)} className="rounded-2xl bg-warm px-3 py-2 active:opacity-80">
              <Text className="text-[12px] font-black text-white">专属池</Text>
            </Pressable>
          </View>
        </Card>
      ) : (
        <Pressable onPress={() => guard({ to: "/bond" as Href })} className="active:opacity-90">
          <Card className="flex-row items-center gap-3 p-4">
            <Text style={{ fontSize: 26 }}>💞</Text>
            <View style={{ flex: 1 }}>
              <Text className="text-[15px] font-black text-fg">情侣 / 闺蜜绑定</Text>
              <Text className="mt-0.5 text-[12px] font-bold text-fg-muted">互填邀请码，解锁双人专属扭蛋池</Text>
            </View>
            <ChevronRight color={t.fgMuted} size={20} strokeWidth={2.4} />
          </Card>
        </Pressable>
      )}

      {/* 资产中心 钻石/扭蛋券 */}
      <View className="rounded-2xl bg-fg p-4" style={{ gap: 12 }}>
        <Text className="text-[13px] font-extrabold text-bg/70">资产中心</Text>
        <View className="flex-row" style={{ gap: 12 }}>
          <View className="flex-row items-center" style={{ gap: 6 }}>
            <Gem color={t.bg} size={18} strokeWidth={2.3} />
            <Text className="text-[22px] font-black text-bg">{wallet.diamonds}</Text>
            <Text className="text-[12px] font-bold text-bg/70">钻石</Text>
          </View>
          <View className="flex-row items-center" style={{ gap: 6 }}>
            <Ticket color={t.bg} size={18} strokeWidth={2.3} />
            <Text className="text-[22px] font-black text-bg">{wallet.gachaTickets}</Text>
            <Text className="text-[12px] font-bold text-bg/70">扭蛋券</Text>
          </View>
        </View>
        <View className="flex-row" style={{ gap: 8 }}>
          <Pressable
            onPress={() => setRecharge(true)}
            className="flex-1 min-h-[42px] items-center justify-center rounded-2xl bg-bg active:opacity-80"
          >
            <Text className="text-[14px] font-black text-fg">充值</Text>
          </Pressable>
          <Pressable
            onPress={() => guard({ to: "/wallet" as Href })}
            className="flex-1 min-h-[42px] items-center justify-center rounded-2xl border border-bg/25 active:opacity-80"
          >
            <Text className="text-[14px] font-black text-bg">明细</Text>
          </Pressable>
        </View>
      </View>

      {/* 快捷入口 */}
      <View className="flex-row" style={{ gap: 8 }}>
        {[
          // 「订单」入口随直购一期隐藏
          { label: "浏览记录", icon: History, onPress: () => router.push("/history" as Href) },
          { label: "收藏袋", icon: Star, onPress: () => router.push("/favorites" as Href) },
        ].map((m) => {
          const Icon = m.icon;
          return (
            <Pressable key={m.label} onPress={m.onPress} className="flex-1 items-center rounded-2xl border border-border bg-surface py-3.5 active:opacity-80" style={{ gap: 6 }}>
              <Icon color={t.aqua} size={20} strokeWidth={2.2} />
              <Text className="text-[12px] font-black text-fg">{m.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* 藏品图鉴 + 溯源 ID */}
      <SectionHeader title="藏品图鉴" action="全部" />
      <View style={{ gap: 10 }}>
        {(ents ?? []).map((e) => (
          <Card key={e.id} className="flex-row items-center p-2.5" >
            <Image source={{ uri: e.thumbUrl }} style={{ width: 64, height: 64, borderRadius: 14 }} contentFit="cover" />
            <View className="ml-3" style={{ flex: 1, gap: 3 }}>
              <Text className="text-[15px] font-black text-fg" numberOfLines={1}>{e.title}</Text>
              <Text className="text-[12px] font-bold text-fg-muted" numberOfLines={1}>{e.license}</Text>
              <View className="flex-row items-center" style={{ gap: 4 }}>
                <ShieldCheck color={t.positive} size={13} strokeWidth={2.4} />
                <Text className="text-[11px] font-extrabold text-positive">溯源 {e.traceId}</Text>
              </View>
            </View>
          </Card>
        ))}
      </View>
      </Screen>
      <FloatingService bottom={100} />
      <RechargeSheet visible={recharge} onClose={() => setRecharge(false)} />
    </View>
  );
}
