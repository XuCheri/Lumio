import { useMemo, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { EmptyState } from "@/components/kit";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { useAccountAssets } from "@/hooks/use-account";
import { THEMES, poolThemes } from "@/lib/pool-meta";
import { useGacha } from "@/store/gacha";
import {
  displayFont,
  imageCardEdge,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import type { GachaItem, GachaPool, Rarity } from "@lumio/shared";

const FILTERS: { key: "all" | Rarity; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "hidden", label: "隐藏" },
  { key: "rare", label: "稀有" },
  { key: "normal", label: "常规" },
];

function ItemCard({ item, n }: { item: GachaItem; n: number }) {
  const t = useTokens();
  const tag =
    item.rarity === "hidden"
      ? { label: "隐藏", bg: t.gold }
      : item.rarity === "rare"
        ? { label: "稀有", bg: t.violet }
        : { label: "常规", bg: "rgba(90,107,134,0.92)" };
  return (
    <View
      style={[
        {
          width: "48.5%",
          aspectRatio: 0.82,
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.16)",
        },
        imageCardEdge(20),
      ]}
    >
      <Image
        source={item.thumbUrl}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={140}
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
          justifyContent: "flex-end",
          padding: 14,
        }}
      >
        <WhiteEdgeWash radius={20} />
        <View
          style={[
            imageTextBubbleCompact,
            { alignSelf: "flex-start", maxWidth: "100%" },
          ]}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: "900",
              fontFamily: displayFont,
              color: imageTitleInk,
            }}
            numberOfLines={1}
          >
            {item.name}
          </Text>
        </View>
      </LinearGradient>
      {item.rarity !== "normal" ? (
        <View
          style={{
            position: "absolute",
            top: 8,
            left: 8,
            backgroundColor: tag.bg,
            paddingHorizontal: 8,
            paddingVertical: 2.5,
            borderRadius: 9,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 10 }}>
            {tag.label}
          </Text>
        </View>
      ) : null}
      {n > 1 ? (
        <View
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            minWidth: 28,
            height: 24,
            paddingHorizontal: 8,
            borderRadius: 12,
            backgroundColor: "rgba(7,17,22,0.66)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 11.5 }}>
            ×{n}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export default function DemoBackpack() {
  const t = useTokens();
  const router = useRouter();
  const owned = useGacha((s) => s.owned);
  const acquiredAt = useGacha((s) => s.acquiredAt);
  const assetsQuery = useAccountAssets();
  const [filter, setFilter] = useState<"all" | Rarity>("all");
  const [theme, setTheme] = useState("综合");
  const [mode, setMode] = useState<"rarity" | "theme" | "hall">("rarity");
  const [sortByTime, setSortByTime] = useState(false);

  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });
  const { data: daily } = useQuery({
    queryKey: ["dailyFree"],
    queryFn: api.getDailyFreePool,
  });

  const { itemMap, itemPool } = useMemo(() => {
    const m = new Map<string, GachaItem>();
    const ip = new Map<string, GachaPool>();
    for (const p of [...(daily ? [daily] : []), ...pools])
      for (const it of p.currentVersion.items) {
        m.set(it.id, it);
        ip.set(it.id, p);
      }
    return { itemMap: m, itemPool: ip };
  }, [pools, daily]);

  type Owned = { item: GachaItem; n: number; at: number; pool?: GachaPool };
  const ownedList = useMemo<Owned[]>(() => {
    if (assetsQuery.account.isRealApi) {
      return (assetsQuery.data ?? []).map((asset) => ({
        item: asset.item,
        n: asset.count,
        at: new Date(asset.acquiredAt).getTime() || 0,
        pool: itemPool.get(asset.itemId),
      }));
    }

    return Object.entries(owned)
      .map(([id, n]) => ({
        item: itemMap.get(id),
        n,
        at: acquiredAt[id] ?? 0,
        pool: itemPool.get(id),
      }))
      .filter((x) => Boolean(x.item)) as Owned[];
  }, [acquiredAt, assetsQuery.account.isRealApi, assetsQuery.data, itemMap, itemPool, owned]);

  const collected = ownedList.length;
  const dups = ownedList.reduce((s, x) => s + Math.max(0, x.n - 1), 0);
  const totalCopies = ownedList.reduce((sum, asset) => sum + asset.n, 0);

  const matched =
    mode === "rarity"
      ? filter === "all"
        ? ownedList
        : ownedList.filter((x) => x.item.rarity === filter)
      : mode === "theme"
        ? theme === "综合"
          ? ownedList
          : ownedList.filter((x) => x.pool && poolThemes(x.pool).has(theme))
        : ownedList; // 按扭蛋馆：全部，下面分组
  const shown = sortByTime ? [...matched].sort((a, b) => b.at - a.at) : matched;

  const hallGroups = Array.from(
    shown.reduce((mp, x) => {
      const k = x.pool?.shopName ?? "其他";
      const a = mp.get(k) ?? [];
      a.push(x);
      mp.set(k, a);
      return mp;
    }, new Map<string, Owned[]>()),
  );

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          {/* nav */}
          <View
            style={{
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Pressable
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/mall")
              }
              hitSlop={8}
              style={{
                position: "absolute",
                left: 22,
                width: 38,
                height: 38,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 18,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              我的背包（演示）
            </Text>
          </View>

          {/* 统计 */}
          <View
            style={[
              {
                flexDirection: "row",
                marginHorizontal: 22,
                marginTop: 10,
                backgroundColor: "rgba(255,255,255,0.30)",
                paddingVertical: 16,
              },
              softCardEdge(22),
            ]}
          >
            {(
              [
                [String(collected), "已收集", t.fg],
                [String(dups), "重复", t.fg],
                [String(totalCopies), "共获得", t.gold],
              ] as const
            ).map(([v, label, color], i) => (
              <View
                key={label}
                style={{
                  flex: 1,
                  alignItems: "center",
                  borderLeftWidth: i === 0 ? 0 : 1,
                  borderLeftColor: "rgba(255,255,255,0.54)",
                }}
              >
                <Text style={{ fontWeight: "800", fontSize: 19, color }}>
                  {v}
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    color: t.fgMuted,
                    fontWeight: "600",
                    marginTop: 2,
                  }}
                >
                  {label}
                </Text>
              </View>
            ))}
          </View>

          {/* 排序 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 22,
              paddingTop: 14,
            }}
          >
            <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>
              共 {collected} 件
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(
                [
                  [false, "按收集"],
                  [true, "按购买时间"],
                ] as const
              ).map(([k, l]) => (
                <Pressable
                  key={l}
                  onPress={() => setSortByTime(k)}
                  style={{
                    height: 28,
                    paddingHorizontal: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor:
                      sortByTime === k ? t.aqua + "14" : "transparent",
                    borderBottomWidth: sortByTime === k ? 1.5 : 0,
                    borderBottomColor: t.aqua,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "800",
                      color: sortByTime === k ? t.aqua : t.fgMuted,
                    }}
                  >
                    {l}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* 分类方式 */}
          <View
            style={{
              flexDirection: "row",
              gap: 8,
              paddingHorizontal: 22,
              paddingTop: 12,
            }}
          >
            {(
              [
                ["rarity", "按稀有度"],
                ["theme", "按题材"],
                ["hall", "按扭蛋馆"],
              ] as const
            ).map(([k, l]) => {
              const on = mode === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setMode(k)}
                  style={{
                    flex: 1,
                    height: 38,
                    alignItems: "center",
                    justifyContent: "center",
                    borderBottomWidth: on ? 2 : 0,
                    borderBottomColor: t.fg,
                  }}
                >
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 12.5,
                      color: on ? t.fg : t.fgMuted,
                    }}
                  >
                    {l}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 子筛选：稀有度 / 题材 */}
          {mode === "rarity" ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                gap: 9,
                paddingHorizontal: 22,
                paddingTop: 12,
              }}
            >
              {FILTERS.map((f) => {
                const on = f.key === filter;
                const tone =
                  f.key === "hidden"
                    ? t.gold
                    : f.key === "rare"
                      ? t.violet
                      : t.fgMuted;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => setFilter(f.key)}
                    style={{
                      height: 36,
                      paddingHorizontal: 17,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 999,
                      backgroundColor: on
                        ? "rgba(9,17,22,0.90)"
                        : "rgba(255,255,255,0.26)",
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: "800",
                        fontSize: 12.5,
                        color: on ? "#fff" : tone,
                      }}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : mode === "theme" ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                gap: 9,
                paddingHorizontal: 22,
                paddingTop: 12,
              }}
            >
              {THEMES.map((c) => {
                const on = c === theme;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setTheme(c)}
                    style={{
                      height: 36,
                      paddingHorizontal: 17,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 999,
                      backgroundColor: on
                        ? "rgba(9,17,22,0.90)"
                        : "rgba(255,255,255,0.26)",
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: on ? "800" : "700",
                        fontSize: 12.5,
                        color: on ? "#fff" : t.fgMuted,
                      }}
                    >
                      {c}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {/* 藏品 */}
          {assetsQuery.account.isRealApi && assetsQuery.account.enabled && assetsQuery.isPending ? (
            <EmptyState title="正在同步藏品" />
          ) : shown.length === 0 ? (
            <EmptyState
              title={collected === 0 ? "还没有藏品" : "该分类下还没有藏品"}
              sub={collected === 0 ? "去扭蛋抽几只吧～" : undefined}
            />
          ) : mode === "hall" ? (
            <View style={{ gap: 16, paddingTop: 16 }}>
              {hallGroups.map(([shop, list]) => (
                <View key={shop} style={{ gap: 10 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      paddingHorizontal: 22,
                    }}
                  >
                    <Text style={{ fontSize: 15 }}>🏬</Text>
                    <Text
                      style={{ fontWeight: "800", fontSize: 15, color: t.fg }}
                      numberOfLines={1}
                    >
                      {shop}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        color: t.fgMuted,
                        fontWeight: "700",
                      }}
                    >
                      {list.length} 件
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      rowGap: 14,
                      paddingHorizontal: 22,
                    }}
                  >
                    {list.map((x) => (
                      <ItemCard key={x.item.id} item={x.item} n={x.n} />
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-between",
                rowGap: 14,
                paddingHorizontal: 22,
                paddingTop: 18,
              }}
            >
              {shown.map((x) => (
                <ItemCard key={x.item.id} item={x.item} n={x.n} />
              ))}
            </View>
          )}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
