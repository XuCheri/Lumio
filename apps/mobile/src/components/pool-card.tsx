import { Image } from "expo-image";
import { Clock, Ticket } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { Card, Pill } from "@/components/ui";
import { useAuthGuard } from "@/lib/auth-guard";
import { useTokens } from "@/theme/tokens";
import { currencyLabel, poolTierLabel, type GachaPool } from "@lumio/shared";

/** 扭蛋池卡片（首页热门 + 扭蛋商城列表共用） */
export function PoolCard({ pool }: { pool: GachaPool }) {
  const t = useTokens();
  const guard = useAuthGuard();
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
          <Pressable
            onPress={() => guard({ run: () => { /* TODO Phase1: 单抽流程（pool ${pool.id}） */ } })}
            className="flex-1 min-h-[40px] items-center justify-center rounded-2xl bg-fg active:opacity-75"
          >
            <Text className="text-[13px] font-black text-bg">单抽</Text>
          </Pressable>
          <Pressable
            onPress={() => guard({ run: () => { /* TODO Phase1: 十连流程（pool ${pool.id}） */ } })}
            className="flex-1 min-h-[40px] items-center justify-center rounded-2xl bg-warm active:opacity-75"
          >
            <Text className="text-[13px] font-black text-white">十连</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}
