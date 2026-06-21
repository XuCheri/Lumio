import { useState } from "react";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { Bell, Search, Sparkles } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { IconButton, Pill, Screen, ScreenHeader, SectionHeader } from "@/components/ui";
import { PoolCard } from "@/components/pool-card";
import { api } from "@/lib/api";
import { useTokens } from "@/theme/tokens";

const FILTERS = ["推荐商家", "今日上新", "即将结束", "隐藏款", "低价抽"];

export default function MallScreen() {
  const t = useTokens();
  const [active, setActive] = useState(0);
  const { data: pools } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const { data: home } = useQuery({ queryKey: ["home"], queryFn: api.getHomeFeed });

  return (
    <Screen>
      <ScreenHeader
        kicker="SHOP POOLS"
        title="扭蛋商城"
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

      {/* 筛选 */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-4">
        {FILTERS.map((f, i) => (
          <Pressable
            key={f}
            onPress={() => setActive(i)}
            className={`min-h-[34px] justify-center rounded-full border px-3.5 ${
              active === i ? "border-warm bg-warm" : "border-border bg-surface"
            }`}
          >
            <Text className={`text-[13px] font-extrabold ${active === i ? "text-white" : "text-fg-muted"}`}>{f}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* 本周人气 */}
      <View className="flex-row items-center overflow-hidden rounded-2xl border border-border bg-surface-muted p-4" style={{ gap: 12 }}>
        <View style={{ flex: 1, gap: 6 }}>
          <Pill tone="warm">本周人气</Pill>
          <Text className="text-[20px] font-black text-fg">三家新馆开池</Text>
          <Text className="text-[13px] font-bold text-fg-muted">头像、壁纸、Live2D 都有新隐藏款</Text>
        </View>
        <View style={{ width: 96, height: 64 }}>
          {(home?.freshCreators ?? []).slice(0, 3).map((c, i) => (
            <Image
              key={c.id}
              source={{ uri: c.avatarUrl }}
              style={{ position: "absolute", left: i * 22, top: 4, width: 52, height: 52, borderRadius: 26, borderWidth: 3, borderColor: t.surface }}
              contentFit="cover"
            />
          ))}
        </View>
      </View>

      {/* 商家奖池 */}
      <SectionHeader title="商家奖池" action="筛选" />
      <View style={{ gap: 12 }}>
        {(pools ?? []).map((pool) => (
          <PoolCard key={pool.id} pool={pool} />
        ))}
      </View>

      {/* 刚刚出货 */}
      <SectionHeader title="刚刚出货" action="更多" />
      <View className="flex-row" style={{ gap: 8 }}>
        {[
          ["夜蝶隐藏款", "夜蝶社 · 2 分钟前"],
          ["薄荷头像套装", "薄荷小径 · 8 分钟前"],
        ].map(([name, meta]) => (
          <View key={name} className="flex-1 rounded-2xl border border-border bg-surface p-3.5" style={{ gap: 6 }}>
            <Sparkles color={t.violet} size={19} strokeWidth={2.3} />
            <Text className="text-[15px] font-black text-fg" numberOfLines={1}>{name}</Text>
            <Text className="text-[11px] font-bold text-fg-muted" numberOfLines={1}>{meta}</Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}
