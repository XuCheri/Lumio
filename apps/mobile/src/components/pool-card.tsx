import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { ChevronRight, Clock, Ticket } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { GlassCard } from "@/components/kit";
import { Pill } from "@/components/ui";
import { gradients, useTokens } from "@/theme/tokens";
import { currencyLabel, poolTierLabel, type GachaPool } from "@lumio/shared";

/** 扭蛋池卡片（首页热门 / 商家 / 会场共用）。毛玻璃卡,整卡点击进详情。 */
export function PoolCard({ pool }: { pool: GachaPool }) {
  const t = useTokens();
  const router = useRouter();
  const progress = pool.collectionTotal > 0 ? pool.collectedCount / pool.collectionTotal : 0;
  const free = pool.unitPrice.amount === 0;
  return (
    <Pressable onPress={() => router.push(`/pool/${pool.id}` as Href)} className="active:opacity-90">
      <GlassCard>
        <View className="h-[150px] overflow-hidden">
          <Image source={{ uri: pool.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={180} />
          <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(61,43,87,0.1)" }} />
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
              <Ticket color={t.coral} size={15} strokeWidth={2.4} />
              <Text className="text-[12px] font-extrabold text-fg">
                {free ? "免费" : `${pool.unitPrice.amount} ${currencyLabel[pool.unitPrice.currency]}/抽`}
              </Text>
            </View>
            {pool.endsAt ? (
              <View className="flex-row items-center" style={{ gap: 4 }}>
                <Clock color={t.lav} size={15} strokeWidth={2.4} />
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
              <LinearGradient colors={gradients.sweet} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${Math.round(progress * 100)}%`, height: "100%" }} />
            </View>
          </View>

          {/* 去抽卡 CTA（整卡可点，此处仅视觉引导） */}
          <LinearGradient colors={gradients.sweet} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 14, marginTop: 2 }}>
            <View style={{ height: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>{free ? "去免费扭蛋" : "去抽卡"}</Text>
              <ChevronRight color="#fff" size={16} strokeWidth={2.6} />
            </View>
          </LinearGradient>
        </View>
      </GlassCard>
    </Pressable>
  );
}
