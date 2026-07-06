import { useMemo, useState } from "react";
import { Image } from "expo-image";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";

import { api } from "@/lib/api";
import { THEMES, poolThemes } from "@/lib/pool-meta";
import { useGacha } from "@/store/gacha";
import { shadow, useTokens } from "@/theme/tokens";
import type { GachaItem, GachaPool, Rarity } from "@lumio/shared";

const web = Platform.OS === "web";
const FILTERS: { key: "all" | Rarity; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "hidden", label: "隐藏" },
  { key: "rare", label: "稀有" },
  { key: "normal", label: "常规" },
];

function rarityStyle(r: Rarity) {
  const border =
    r === "hidden"
      ? { borderWidth: 2.5, borderColor: "#F4C95D" }
      : r === "rare"
        ? { borderWidth: 2, borderColor: "#B79CF5" }
        : { borderWidth: 1.5, borderColor: "#CDE7EA" };
  const glow: any =
    web && r === "hidden"
      ? { boxShadow: "0 0 12px rgba(244,201,93,0.75)" }
      : web && r === "rare"
        ? { boxShadow: "0 0 10px rgba(183,156,245,0.6)" }
        : null;
  return { border, glow };
}

function ItemCard({ item, n }: { item: GachaItem; n: number }) {
  const t = useTokens();
  const { border, glow } = rarityStyle(item.rarity);
  const tag =
    item.rarity === "hidden"
      ? { label: "隐藏", bg: t.gold }
      : item.rarity === "rare"
        ? { label: "稀有", bg: t.violet }
        : { label: "常规", bg: "rgba(90,107,134,0.92)" };
  return (
    <View style={[{ width: "48.5%", borderRadius: 18, overflow: "hidden", backgroundColor: t.surface }, border, glow, shadow(t, "sm")]}>
      <View style={{ aspectRatio: 1 }}>
        <Image source={{ uri: item.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={140} />
        <View style={{ position: "absolute", top: 8, left: 8, backgroundColor: tag.bg, paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 9 }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 10 }}>{tag.label}</Text>
        </View>
        {n > 1 ? (
          <View style={{ position: "absolute", top: 8, right: 8, minWidth: 26, height: 22, paddingHorizontal: 7, borderRadius: 11, backgroundColor: "rgba(22,36,63,0.72)", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>×{n}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ paddingVertical: 10, paddingHorizontal: 12, backgroundColor: t.surface }}>
        <Text style={{ fontSize: 13.5, fontWeight: "800", color: t.fg }} numberOfLines={1}>
          {item.name}
        </Text>
      </View>
    </View>
  );
}

export default function BackpackScreen() {
  const t = useTokens();
  const router = useRouter();
  const owned = useGacha((s) => s.owned);
  const acquiredAt = useGacha((s) => s.acquiredAt);
  const [filter, setFilter] = useState<"all" | Rarity>("all");
  const [theme, setTheme] = useState("综合");
  const [mode, setMode] = useState<"rarity" | "theme" | "hall">("rarity");
  const [sortByTime, setSortByTime] = useState(false);

  const { data: pools = [] } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const { data: daily } = useQuery({ queryKey: ["dailyFree"], queryFn: api.getDailyFreePool });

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
  const ownedList = Object.entries(owned)
    .map(([id, n]) => ({ item: itemMap.get(id), n, at: acquiredAt[id] ?? 0, pool: itemPool.get(id) }))
    .filter((x) => Boolean(x.item)) as Owned[];

  const collected = ownedList.length;
  const dups = ownedList.reduce((s, x) => s + Math.max(0, x.n - 1), 0);
  const guangxie = dups * 6;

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
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <SafeAreaView edges={["top"]}>
        {/* nav */}
        <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/mall"))}
            hitSlop={8}
            style={[{ position: "absolute", left: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
          >
            <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>我的背包</Text>
        </View>

        {/* 统计 */}
        <View style={{ flexDirection: "row", marginHorizontal: 18, marginTop: 8, backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border, borderRadius: 18, paddingVertical: 14 }}>
          {([
            [String(collected), "已收集", t.fg],
            [String(dups), "重复", t.fg],
            [String(guangxie), "可兑光屑", t.gold],
          ] as const).map(([v, label, color], i) => (
            <View key={label} style={{ flex: 1, alignItems: "center", borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: t.border }}>
              <Text style={{ fontWeight: "800", fontSize: 19, color }}>{v}</Text>
              <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginTop: 2 }}>{label}</Text>
            </View>
          ))}
        </View>

        {/* 排序 */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 14 }}>
          <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>共 {collected} 件</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {([[false, "按收集"], [true, "按购买时间"]] as const).map(([k, l]) => (
              <Pressable key={l} onPress={() => setSortByTime(k)} style={{ height: 28, paddingHorizontal: 12, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: sortByTime === k ? t.aqua + "14" : "transparent", borderWidth: 1, borderColor: sortByTime === k ? t.aqua : t.border }}>
                <Text style={{ fontSize: 11.5, fontWeight: "800", color: sortByTime === k ? t.aqua : t.fgMuted }}>{l}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* 分类方式 */}
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 18, paddingTop: 12 }}>
          {([["rarity", "按稀有度"], ["theme", "按题材"], ["hall", "按扭蛋馆"]] as const).map(([k, l]) => {
            const on = mode === k;
            return (
              <Pressable
                key={k}
                onPress={() => setMode(k)}
                style={{ flex: 1, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: on ? t.fg : t.surface, borderWidth: on ? 0 : 1, borderColor: t.border }}
              >
                <Text style={{ fontWeight: "800", fontSize: 12.5, color: on ? t.bg : t.fgMuted }}>{l}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* 子筛选：稀有度 / 题材 */}
        {mode === "rarity" ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9, paddingHorizontal: 18, paddingTop: 12 }}>
            {FILTERS.map((f) => {
              const on = f.key === filter;
              const tone = f.key === "hidden" ? t.gold : f.key === "rare" ? t.violet : t.fgMuted;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => setFilter(f.key)}
                  style={{ height: 32, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: on ? t.aqua : t.surface, borderWidth: on ? 0 : 1, borderColor: f.key === "hidden" ? t.gold + "66" : t.border }}
                >
                  <Text style={{ fontWeight: "800", fontSize: 12.5, color: on ? "#fff" : tone }}>{f.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : mode === "theme" ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9, paddingHorizontal: 18, paddingTop: 12 }}>
            {THEMES.map((c) => {
              const on = c === theme;
              return (
                <Pressable
                  key={c}
                  onPress={() => setTheme(c)}
                  style={{ height: 32, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: on ? t.aqua : t.surface, borderWidth: on ? 0 : 1, borderColor: t.border }}
                >
                  <Text style={{ fontWeight: on ? "800" : "700", fontSize: 12.5, color: on ? "#fff" : t.fgMuted }}>{c}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* 藏品 */}
        {shown.length === 0 ? (
          <View style={{ padding: 48, alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 34 }}>🎴</Text>
            <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>
              {collected === 0 ? "还没有藏品，去扭蛋抽几只吧～" : "该分类下还没有藏品"}
            </Text>
          </View>
        ) : mode === "hall" ? (
          <View style={{ gap: 16, paddingTop: 16 }}>
            {hallGroups.map(([shop, list]) => (
              <View key={shop} style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18 }}>
                  <Text style={{ fontSize: 15 }}>🏬</Text>
                  <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }} numberOfLines={1}>{shop}</Text>
                  <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "700" }}>{list.length} 件</Text>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 14, paddingHorizontal: 18 }}>
                  {list.map((x) => (
                    <ItemCard key={x.item.id} item={x.item} n={x.n} />
                  ))}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 14, paddingHorizontal: 18, paddingTop: 18 }}>
            {shown.map((x) => (
              <ItemCard key={x.item.id} item={x.item} n={x.n} />
            ))}
          </View>
        )}
      </SafeAreaView>
    </ScrollView>
  );
}
