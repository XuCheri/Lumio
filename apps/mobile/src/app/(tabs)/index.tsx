import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { Bell, Clock, Gift, Search, Sparkles, Ticket } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { Card, IconButton, Pill, Screen, ScreenHeader, SectionHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useTokens } from "@/theme/tokens";
import { categoryLabel, currencyLabel, poolTierLabel, type GachaPool } from "@lumio/shared";

export default function GachaHomeScreen() {
  const t = useTokens();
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

      {/* 每日免费扭蛋 —— 引流钩子 */}
      <Pressable className="overflow-hidden rounded-2xl active:opacity-90">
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

      {/* 话题 chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-4">
        {["推荐", "限定池", "联名", "情侣闺蜜", "隐藏款", "低价抽"].map((topic, i) => (
          <View
            key={topic}
            className={`min-h-[34px] justify-center rounded-full border px-3.5 ${
              i === 0 ? "border-fg bg-fg" : "border-border bg-surface"
            }`}
          >
            <Text className={`text-[13px] font-extrabold ${i === 0 ? "text-bg" : "text-fg-muted"}`}>
              {topic}
            </Text>
          </View>
        ))}
      </ScrollView>

      {/* 分类圆形 */}
      <View className="flex-row flex-wrap justify-between" style={{ rowGap: 12 }}>
        {(home?.categories ?? []).map((c) => (
          <Pressable key={c.category} className="items-center" style={{ width: "16%", gap: 5 }}>
            <View className="h-12 w-12 items-center justify-center rounded-full border border-border bg-surface">
              <Sparkles color={t.aqua} size={20} strokeWidth={1.9} />
            </View>
            <Text className="text-[12px] font-extrabold text-fg" numberOfLines={1}>
              {categoryLabel[c.category]}
            </Text>
          </Pressable>
        ))}
      </View>

      <SectionHeader title="精选扭蛋池" action="全部" />
      <View style={{ gap: 12 }}>
        {(home?.featuredPools ?? []).map((pool) => (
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
    </Screen>
  );
}

function PoolCard({ pool }: { pool: GachaPool }) {
  const t = useTokens();
  const progress = pool.collectionTotal > 0 ? pool.collectedCount / pool.collectionTotal : 0;
  return (
    <Card className="overflow-hidden">
      <View className="h-[150px] overflow-hidden">
        <Image source={{ uri: pool.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={180} />
        <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(20,16,28,0.12)" }} />
        <View style={{ position: "absolute", left: 12, top: 12 }}>
          <Pill tone={pool.tier === "limited" ? "warm" : "violet"}>{poolTierLabel[pool.tier]}</Pill>
        </View>
        {pool.boundOnly ? (
          <View style={{ position: "absolute", right: 12, top: 12 }}>
            <Pill tone="warm">绑定专属</Pill>
          </View>
        ) : null}
      </View>

      <View className="p-3.5" style={{ gap: 10 }}>
        <View className="flex-row items-center justify-between">
          <View style={{ flex: 1 }}>
            <Text className="text-[19px] font-black text-fg" numberOfLines={1}>{pool.title}</Text>
            <Text className="text-[12px] font-bold text-fg-muted">{pool.shopName}</Text>
          </View>
          <Pill tone="gold">概率公开</Pill>
        </View>

        <View className="flex-row items-center" style={{ gap: 14 }}>
          <View className="flex-row items-center" style={{ gap: 4 }}>
            <Ticket color={t.warm} size={15} strokeWidth={2.4} />
            <Text className="text-[12px] font-extrabold text-fg">
              {pool.unitPrice.amount === 0 ? "免费" : `${pool.unitPrice.amount} ${currencyLabel[pool.unitPrice.currency]}/抽`}
            </Text>
          </View>
          {pool.endsAt ? (
            <View className="flex-row items-center" style={{ gap: 4 }}>
              <Clock color={t.aqua} size={15} strokeWidth={2.4} />
              <Text className="text-[12px] font-bold text-fg-muted">即将结束</Text>
            </View>
          ) : null}
        </View>

        {/* 收集进度 */}
        <View style={{ gap: 6 }}>
          <View className="flex-row justify-between">
            <Text className="text-[12px] font-bold text-fg-muted">收集进度</Text>
            <Text className="text-[12px] font-extrabold text-fg">
              {pool.collectedCount}/{pool.collectionTotal}
            </Text>
          </View>
          <View className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
            <View style={{ width: `${Math.round(progress * 100)}%`, height: "100%", backgroundColor: t.aqua }} />
          </View>
        </View>

        <View className="flex-row" style={{ gap: 8 }}>
          <Pressable className="flex-1 min-h-[40px] items-center justify-center rounded-2xl bg-fg active:opacity-75">
            <Text className="text-[13px] font-black text-bg">单抽</Text>
          </Pressable>
          <Pressable className="flex-1 min-h-[40px] items-center justify-center rounded-2xl bg-warm active:opacity-75">
            <Text className="text-[13px] font-black text-white">十连</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}
