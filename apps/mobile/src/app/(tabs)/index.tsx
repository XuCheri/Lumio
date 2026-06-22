import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight, Gift, Search, Sparkles } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { IconButton, Pill, Screen, ScreenHeader, SectionHeader } from "@/components/ui";
import { PoolCard } from "@/components/pool-card";
import { api } from "@/lib/api";
import { useAuthGuard } from "@/lib/auth-guard";
import { shadow, useTokens } from "@/theme/tokens";
import { categoryLabel } from "@lumio/shared";

export default function HomeScreen() {
  const t = useTokens();
  const router = useRouter();
  const guard = useAuthGuard();
  const { data: home } = useQuery({ queryKey: ["home"], queryFn: api.getHomeFeed });
  const { data: daily } = useQuery({ queryKey: ["dailyFree"], queryFn: api.getDailyFreePool });

  return (
    <Screen>
      <ScreenHeader
        kicker="L U M I O"
        title="光与水"
        right={
          <View className="flex-row" style={{ gap: 8 }}>
            <IconButton>
              <Search color={t.fg} size={19} strokeWidth={2.1} />
            </IconButton>
            <IconButton>
              <Bell color={t.fg} size={19} strokeWidth={2.1} />
            </IconButton>
          </View>
        }
      />

      <View className="rounded-2xl border border-border bg-surface px-4 py-2.5 flex-row items-center" style={[{ gap: 8 }, shadow(t, "sm")]}>
        <Search color={t.fgMuted} size={18} strokeWidth={2.2} />
        <Text className="text-[14px] font-semibold text-fg-muted">搜索作品、画师、系列</Text>
      </View>

      {/* 每日免费扭蛋 —— 引流钩子 */}
      <Pressable onPress={() => guard({ to: "/mall" })} style={shadow(t, "sm")} className="overflow-hidden rounded-2xl active:opacity-90">
        <View className="flex-row items-center justify-between bg-violet/15 p-4">
          <View style={{ gap: 6, flex: 1 }}>
            <View className="flex-row items-center" style={{ gap: 6 }}>
              <Gift color={t.violet} size={18} strokeWidth={2.4} />
              <Text className="text-[17px] font-black text-fg">每日免费扭蛋</Text>
            </View>
            <Text className="text-[12px] font-bold text-fg-muted">
              今日还可免费抽 1 次 · 概率公开 · {daily?.collectionTotal ?? 30} 款可收集
            </Text>
          </View>
          <View className="rounded-2xl bg-violet px-4 py-2.5">
            <Text className="text-[13px] font-black text-white">立即抽</Text>
          </View>
        </View>
      </Pressable>

      {/* 分类圆形 */}
      <View className="flex-row flex-wrap justify-between" style={{ rowGap: 12 }}>
        {(home?.categories ?? []).map((c) => (
          <Pressable key={c.category} className="items-center" style={{ width: "16%", gap: 5 }}>
            <View className="h-12 w-12 items-center justify-center rounded-full border border-border bg-surface" style={shadow(t, "sm")}>
              <Sparkles color={t.aqua} size={20} strokeWidth={1.9} />
            </View>
            <Text className="text-[12px] font-extrabold text-fg" numberOfLines={1}>
              {categoryLabel[c.category]}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* 热门扭蛋池 —— 入口到扭蛋商城 */}
      <Pressable className="flex-row items-center justify-between" style={{ gap: 8 }} onPress={() => router.push("/mall")}>
        <Text className="text-[19px] font-black text-fg">热门扭蛋池</Text>
        <View className="flex-row items-center" style={{ gap: 2 }}>
          <Text className="text-[13px] font-bold text-aqua">去商城</Text>
          <ChevronRight color={t.aqua} size={14} strokeWidth={2.4} />
        </View>
      </Pressable>
      <View style={{ gap: 12 }}>
        {(home?.featuredPools ?? []).slice(0, 2).map((pool) => (
          <PoolCard key={pool.id} pool={pool} />
        ))}
      </View>

      <SectionHeader title="直购精选" action="更多" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-4">
        {(home?.directPicks ?? []).map((p) => (
          <Pressable key={p.id} className="w-[150px] overflow-hidden rounded-2xl active:opacity-90">
            <View className="h-[190px] justify-end overflow-hidden rounded-2xl">
              <Image source={{ uri: p.coverUrl }} style={{ position: "absolute", width: "100%", height: "100%" }} contentFit="cover" transition={180} />
              <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.22)" }} />
              <View className="p-2.5" style={{ gap: 3 }}>
                <Text className="text-[15px] font-black text-white" numberOfLines={1}>{p.title}</Text>
                <Text className="text-[12px] font-bold text-white/80" numberOfLines={1}>by {p.creatorName}</Text>
                <Text className="mt-0.5 text-[16px] font-black text-gold">¥{p.priceCny}</Text>
              </View>
            </View>
          </Pressable>
        ))}
      </ScrollView>

      <SectionHeader title="画师上新" action="换一组" />
      <View style={{ gap: 8 }}>
        {(home?.freshCreators ?? []).map((c) => (
          <View key={c.id} className="flex-row items-center rounded-2xl border border-border bg-surface p-2.5" style={{ gap: 10 }}>
            <Image source={{ uri: c.avatarUrl }} style={{ width: 44, height: 44, borderRadius: 14 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <Text className="text-[15px] font-black text-fg" numberOfLines={1}>{c.shopName} · {c.displayName}</Text>
              <Text className="text-[12px] font-bold text-fg-muted" numberOfLines={1}>关注 {c.followerCount} · 评分 {c.rating ?? "—"}</Text>
            </View>
            <Pill tone="aqua">关注</Pill>
          </View>
        ))}
      </View>
    </Screen>
  );
}
