import { useEffect, useState } from "react";
import { Image } from "expo-image";
import { Animated, Easing, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight, Crown, Search } from "lucide-react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";

import { IconButton } from "@/components/ui";
import { api } from "@/lib/api";
import { useGacha } from "@/store/gacha";
import { useMembership } from "@/store/membership";
import { shadow, useTokens } from "@/theme/tokens";
import { membershipTierLabel, type Creator, type GachaPool } from "@lumio/shared";

const CATEGORIES = ["综合", "限定", "情侣款", "闺蜜款", "日系", "Q版", "古风"];

function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

// 萌系迷你扭蛋机（每日免费 banner 用）
function MiniMachine() {
  return (
    <Svg width={84} height={96} viewBox="0 0 84 96">
      <Circle cx={42} cy={34} r={30} fill="rgba(255,255,255,0.4)" stroke="#fff" strokeWidth={2.5} />
      <Circle cx={34} cy={38} r={9} fill="#F4C56B" />
      <Path d="M25 38a9 9 0 0 1 18 0Z" fill="#FFE9BD" />
      <Circle cx={52} cy={32} r={8} fill="#fff" />
      <Path d="M44 32a8 8 0 0 1 16 0Z" fill="#DCEBFF" />
      <Ellipse cx={32} cy={22} rx={11} ry={6} fill="#fff" opacity={0.55} />
      <Rect x={18} y={60} width={48} height={32} rx={12} fill="#fff" />
      <Rect x={17} y={56} width={50} height={9} rx={4.5} fill="#2F6FD8" />
      <Circle cx={42} cy={76} r={8} fill="#CDE5FF" stroke="#2F6FD8" strokeWidth={2.5} />
    </Svg>
  );
}

function Tag({ bg, color = "#fff", children }: { bg: string; color?: string; children: string }) {
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
      <Text style={{ fontSize: 9, fontWeight: "800", color }}>{children}</Text>
    </View>
  );
}

function ShopChip({ name, self }: { name: string; self: boolean }) {
  const t = useTokens();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: self ? t.aqua : t.warm }} />
      <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
        {name}
      </Text>
      <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: self ? t.gold : t.warm }}>
        <Text style={{ fontSize: 8.5, fontWeight: "800", color: "#fff" }}>{self ? "自营" : "入驻"}</Text>
      </View>
    </View>
  );
}

function PriceText({ amount, perDraw = true }: { amount: number; perDraw?: boolean }) {
  const t = useTokens();
  return (
    <Text style={{ fontSize: 14, color: t.aqua, fontWeight: "800" }}>
      {amount}💎
      {perDraw ? <Text style={{ fontSize: 10, color: t.fgMuted, fontWeight: "600" }}>/抽</Text> : null}
    </Text>
  );
}

function SectionTitle({ title, more }: { title: string; more?: boolean }) {
  const t = useTokens();
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginHorizontal: 18, marginTop: 22, marginBottom: 12 }}
    >
      <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>{title}</Text>
      {more ? <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>更多 ›</Text> : null}
    </View>
  );
}

function HCard({ pool, rank, onPress }: { pool: GachaPool; rank?: number; onPress: () => void }) {
  const t = useTokens();
  const rankBg = rank === 1 ? "#D99A2E" : rank === 2 ? "#A9B6CC" : rank === 3 ? "#C9805A" : "rgba(255,255,255,0.9)";
  return (
    <Pressable onPress={onPress} style={[{ width: 142, borderRadius: 20, overflow: "hidden", backgroundColor: t.surface }, shadow(t, "sm")]}>
      <View style={{ height: 178 }}>
        <Image source={{ uri: pool.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
        {rank ? (
          <View
            style={{ position: "absolute", top: 8, left: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: rankBg, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#fff" }}
          >
            <Text style={{ color: rank <= 3 ? "#fff" : t.fgMuted, fontWeight: "800", fontSize: 14 }}>{rank}</Text>
          </View>
        ) : (
          <View style={{ position: "absolute", top: 8, right: 8 }}>
            <Tag bg={t.positive}>新品</Tag>
          </View>
        )}
      </View>
      <View style={{ padding: 11, gap: 6 }}>
        <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }} numberOfLines={1}>
          {pool.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600" }}>已售 {fmtCount(pool.soldCount)}</Text>
          <Text style={{ fontSize: 13, color: t.aqua, fontWeight: "800" }}>{pool.unitPrice.amount}💎</Text>
        </View>
      </View>
    </Pressable>
  );
}

const MASONRY_H = [212, 258, 196, 244, 228, 204];

function PoolGridCard({ pool, self, h, onPress }: { pool: GachaPool; self: boolean; h: number; onPress: () => void }) {
  const t = useTokens();
  const limited = pool.tier === "limited";
  return (
    <Pressable onPress={onPress} style={[{ borderRadius: 20, overflow: "hidden", backgroundColor: t.surface }, shadow(t, "sm")]}>
      <View style={{ height: h }}>
        <Image source={{ uri: pool.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
        <View style={{ position: "absolute", top: 8, left: 8 }}>
          <Tag bg={limited ? t.violet : t.warm}>{limited ? "限定" : "普通"}</Tag>
        </View>
        <View style={{ position: "absolute", top: 8, right: 8, backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
          <Text style={{ fontSize: 9, fontWeight: "800", color: t.gold }}>概率公开</Text>
        </View>
      </View>
      <View style={{ padding: 12, gap: 7 }}>
        <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }} numberOfLines={1}>
          {pool.title}
        </Text>
        <ShopChip name={pool.shopName} self={self} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600" }}>已售 {fmtCount(pool.soldCount)}</Text>
          <PriceText amount={pool.unitPrice.amount} />
        </View>
      </View>
    </Pressable>
  );
}

function FloatBtn({ emoji, label, badge, badgeColor, onPress }: { emoji: string; label: string; badge?: number; badgeColor: string; onPress: () => void }) {
  const t = useTokens();
  return (
    <Pressable onPress={onPress} style={{ position: "relative" }}>
      <View
        style={[
          { width: 60, height: 60, borderRadius: 30, backgroundColor: "rgba(255,255,255,0.9)", borderWidth: 1.5, borderColor: "#DCEBFF", alignItems: "center", justifyContent: "center" },
          shadow(t, "lg"),
        ]}
      >
        <Text style={{ fontSize: 22, lineHeight: 26 }}>{emoji}</Text>
        <Text style={{ fontSize: 8.5, color: t.fgMuted, fontWeight: "800", marginTop: 1 }}>{label}</Text>
      </View>
      {badge && badge > 0 ? (
        <View style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: badgeColor, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 11 }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function FloatingBag() {
  const t = useTokens();
  const router = useRouter();
  const ownedCount = useGacha((s) => Object.keys(s.owned).length);
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(
      Animated.timing(y, { toValue: 1, duration: 3000, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== "web" }),
    );
    a.start();
    return () => a.stop();
  }, [y]);
  return (
    <Animated.View
      style={{ position: "absolute", right: 16, bottom: 104, gap: 14, transform: [{ translateY: y.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -5, 0] }) }] }}
    >
      <FloatBtn emoji="🎒" label="背包" badge={ownedCount} badgeColor={t.danger} onPress={() => router.push("/backpack" as Href)} />
      <FloatBtn emoji="🛒" label="购物车" badgeColor={t.positive} onPress={() => router.push("/cart" as Href)} />
    </Animated.View>
  );
}

export default function MallScreen() {
  const t = useTokens();
  const router = useRouter();
  const [active, setActive] = useState(0);

  const { data: pools = [] } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const { data: daily } = useQuery({ queryKey: ["dailyFree"], queryFn: api.getDailyFreePool });
  const { data: creators = [] } = useQuery({ queryKey: ["creators"], queryFn: api.getCreators });
  const wallet = useGacha((s) => s.wallet);
  const topUp = useGacha((s) => s.topUp);
  const memberTier = useMembership((s) => s.tier);
  const isMember = memberTier !== "none";
  const freeLeft = useMembership((s) => s.freeDrawsLeft());
  const dailyTotal = useMembership((s) => s.dailyFreeTotal());

  const modelById = new Map<string, Creator["model"]>(creators.map((c) => [c.id, c.model]));
  const isSelf = (p: GachaPool) => modelById.get(p.creatorId) === "direct_signed";
  const goPool = (id: string) => router.push(`/pool/${id}` as Href);

  const hot = [...pools].sort((a, b) => b.soldCount - a.soldCount).slice(0, 4);
  const fresh = [...pools]
    .sort((a, b) => b.currentVersion.publishedAt.localeCompare(a.currentVersion.publishedAt))
    .slice(0, 3);
  const ending = pools.filter((p) => p.tier === "limited" && p.endsAt).slice(0, 2);

  return (
    <View className="flex-1">
      <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
      <SafeAreaView edges={["top"]}>
        {/* 标题栏 */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 6 }}>
          <Text style={{ fontWeight: "800", fontSize: 26, color: t.fg }}>扭蛋商城</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <IconButton>
              <Search color={t.fg} size={19} strokeWidth={2.2} />
            </IconButton>
            <IconButton>
              <Bell color={t.fg} size={19} strokeWidth={2.2} />
            </IconButton>
          </View>
        </View>

        {/* 钱包条 */}
        <View
          style={[{ flexDirection: "row", alignItems: "center", marginHorizontal: 18, marginTop: 12, backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10 }]}
        >
          <Text style={{ fontSize: 15, marginRight: 6 }}>💎</Text>
          <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>{wallet.diamonds}</Text>
          <View style={{ width: 1, height: 16, backgroundColor: t.border, marginHorizontal: 14 }} />
          <Text style={{ fontSize: 15, marginRight: 6 }}>🎫</Text>
          <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>{wallet.gachaTickets}</Text>
          <Text
            onPress={() => topUp(100)}
            style={{ marginLeft: "auto", color: t.aqua, fontWeight: "800", fontSize: 13 }}
          >
            充值
          </Text>
        </View>

        {/* 会员入口 */}
        <Pressable
          onPress={() => router.push("/membership" as Href)}
          style={[{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 18, marginTop: 12, backgroundColor: "#3A3357", borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12 }, shadow(t, "sm")]}
        >
          <Crown size={20} color={t.gold} strokeWidth={2.3} fill={t.gold} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "800", fontSize: 14, color: "#fff" }}>{isMember ? membershipTierLabel[memberTier] : "开通会员"}</Text>
            <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.85)", fontWeight: "600", marginTop: 1 }}>
              {isMember ? `今日免费扭蛋剩余 ${freeLeft}/${dailyTotal} 次` : "每日免费扭蛋 · 每月水印/流量券 · 抽卡折扣"}
            </Text>
          </View>
          <ChevronRight size={18} color="rgba(255,255,255,0.85)" strokeWidth={2.2} />
        </Pressable>

        {/* 会员每日免费扭蛋 banner */}
        <Pressable
          onPress={() => (isMember ? daily && goPool(daily.id) : router.push("/membership" as Href))}
          style={[{ marginHorizontal: 18, marginTop: 14, borderRadius: 24, overflow: "hidden", backgroundColor: t.violet, flexDirection: "row", alignItems: "center", padding: 18 }, shadow(t, "md")]}
        >
          <View style={{ position: "absolute", width: 120, height: 120, borderRadius: 60, backgroundColor: "rgba(255,255,255,0.18)", top: -30, right: 30 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "800", fontSize: 19, color: "#fff" }}>会员每日免费扭蛋</Text>
            <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.92)", fontWeight: "600", marginTop: 4 }}>
              {isMember ? `今日剩余 ${freeLeft}/${dailyTotal} 次 · 概率公开` : "开通会员即享每日免费扭蛋 · 概率公开"}
            </Text>
            <View style={{ marginTop: 12, alignSelf: "flex-start", height: 36, paddingHorizontal: 20, borderRadius: 18, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: t.aqua, fontWeight: "800", fontSize: 14 }}>{isMember ? "免费扭一次 ✦" : "开通会员 ✦"}</Text>
            </View>
          </View>
          <MiniMachine />
        </Pressable>

        {/* 排行榜入口 */}
        <Pressable
          onPress={() => router.push("/ranking?tab=gacha" as Href)}
          style={[{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 18, marginTop: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12 }, shadow(t, "sm")]}
        >
          <Text style={{ fontSize: 20 }}>🏆</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }}>扭蛋排行榜</Text>
          </View>
          <ChevronRight size={18} color={t.fgMuted} strokeWidth={2.2} />
        </Pressable>

        {/* 分类 chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 18, paddingTop: 16 }}
        >
          {CATEGORIES.map((c, i) => {
            const on = i === active;
            return (
              <Pressable
                key={c}
                onPress={() => setActive(i)}
                style={{ height: 34, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: on ? t.aqua : t.surface, borderWidth: on ? 0 : 1, borderColor: t.border }}
              >
                <Text style={{ fontWeight: on ? "800" : "700", fontSize: 13, color: on ? "#fff" : t.fgMuted }}>{c}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 热销榜 */}
        <SectionTitle title="🔥 热销榜" more />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 18 }}>
          {hot.map((p, i) => (
            <HCard key={p.id} pool={p} rank={i + 1} onPress={() => goPool(p.id)} />
          ))}
        </ScrollView>

        {/* 新上新 */}
        <SectionTitle title="✨ 新上新" more />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 18 }}>
          {fresh.map((p) => (
            <HCard key={p.id} pool={p} onPress={() => goPool(p.id)} />
          ))}
        </ScrollView>

        {/* 限定 · 即将结束 */}
        {ending.length > 0 ? (
          <>
            <SectionTitle title="⏰ 限定 · 即将结束" />
            <View style={{ paddingHorizontal: 18, gap: 12 }}>
              {ending.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => goPool(p.id)}
                  style={[{ flexDirection: "row", borderRadius: 22, overflow: "hidden", backgroundColor: t.surface }, shadow(t, "sm")]}
                >
                  <View style={{ width: 130 }}>
                    <Image source={{ uri: p.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
                    <View style={{ position: "absolute", top: 8, left: 8 }}>
                      <Tag bg={t.violet}>限定</Tag>
                    </View>
                  </View>
                  <View style={{ flex: 1, padding: 14, justifyContent: "center" }}>
                    <Text style={{ fontWeight: "800", fontSize: 16, color: t.fg }} numberOfLines={1}>
                      {p.title}
                    </Text>
                    <View
                      style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, backgroundColor: t.danger + "1A", borderWidth: 1, borderColor: t.danger + "4D", paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14 }}
                    >
                      <Text style={{ fontSize: 12, color: t.danger, fontWeight: "800", letterSpacing: 0.4 }}>距结束 03:12:45</Text>
                    </View>
                    <View style={{ marginTop: 10 }}>
                      <PriceText amount={p.unitPrice.amount} />
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {/* 全部奖池 masonry */}
        <SectionTitle title="全部奖池" />
        <View style={{ flexDirection: "row", paddingHorizontal: 14, gap: 10 }}>
          {[0, 1].map((col) => (
            <View key={col} style={{ flex: 1, gap: 10 }}>
              {pools
                .filter((_, i) => i % 2 === col)
                .map((p, i) => (
                  <PoolGridCard key={p.id} pool={p} self={isSelf(p)} h={MASONRY_H[(i * 2 + col) % MASONRY_H.length]} onPress={() => goPool(p.id)} />
                ))}
            </View>
          ))}
        </View>
      </SafeAreaView>
      </ScrollView>
      <FloatingBag />
    </View>
  );
}
