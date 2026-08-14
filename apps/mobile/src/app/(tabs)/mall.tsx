import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight, Crown, Search } from "lucide-react-native";

import { RechargeSheet } from "@/components/recharge-sheet";
import { SceneBackground } from "@/components/scene-bg";
import { GalleryGroup, WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { THEMES, poolThemes } from "@/lib/pool-meta";
import { useGacha } from "@/store/gacha";
import { useMembership } from "@/store/membership";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import {
  membershipTierLabel,
  type Creator,
  type GachaPool,
} from "@lumio/shared";

function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function Tag({
  children,
  tone = "light",
}: {
  children: string;
  tone?: "light" | "dark" | "warm";
}) {
  const backgroundColor =
    tone === "dark"
      ? "rgba(7,17,22,0.74)"
      : tone === "warm"
        ? "rgba(198,128,90,0.78)"
        : "rgba(245,251,253,0.82)";
  return (
    <View
      style={{
        backgroundColor,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 999,
      }}
    >
      <Text
        style={{
          fontSize: 9,
          fontWeight: "800",
          color: tone === "light" ? "#29434F" : "#FFFFFF",
          letterSpacing: 0.5,
        }}
      >
        {children}
      </Text>
    </View>
  );
}

function ShopChip({ name, self }: { name: string; self: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View
        style={{
          width: 5,
          height: 5,
          borderRadius: 3,
          backgroundColor: self ? "#BDEBFA" : "#F2CFBF",
        }}
      />
      <Text
        style={{
          fontSize: 10,
          color: "rgba(255,255,255,0.78)",
          fontWeight: "700",
          flexShrink: 1,
        }}
        numberOfLines={1}
      >
        {self ? "LUMIO 自营" : "入驻创作者"} · {name}
      </Text>
    </View>
  );
}

function PriceText({
  amount,
  perDraw = true,
}: {
  amount: number;
  perDraw?: boolean;
}) {
  return (
    <Text style={{ fontSize: 14, color: "#FFFFFF", fontWeight: "800" }}>
      {amount}💎
      {perDraw ? (
        <Text
          style={{
            fontSize: 10,
            color: "rgba(255,255,255,0.7)",
            fontWeight: "600",
          }}
        >
          /抽
        </Text>
      ) : null}
    </Text>
  );
}

function HCard({
  pool,
  rank,
  lead = false,
  sectionLabel,
  sectionMeta = "VIEW ALL",
  onPress,
}: {
  pool: GachaPool;
  rank?: number;
  lead?: boolean;
  sectionLabel?: string;
  sectionMeta?: string;
  onPress: () => void;
}) {
  const t = useTokens();
  const rankBg =
    rank === 1
      ? "#D99A2E"
      : rank === 2
        ? "#A9B6CC"
        : rank === 3
          ? "#C9805A"
          : "rgba(255,255,255,0.9)";
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: lead ? 174 : 146,
        height: lead ? 236 : 204,
        marginTop: lead ? 0 : 32,
        overflow: "hidden",
        backgroundColor: t.surfaceMuted,
        ...softCardEdge(21),
      }}
    >
      <Image
        source={pool.coverUrl}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={160}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "rgba(28,66,81,0.06)" },
        ]}
      />
      <LinearGradient
        colors={["transparent", "rgba(7,17,22,0.12)", "rgba(7,17,22,0.9)"]}
        locations={[0.3, 0.56, 1]}
        style={StyleSheet.absoluteFill}
      />
      <WhiteEdgeWash radius={21} />
      {sectionLabel ? (
        <View style={{ position: "absolute", top: 13, left: 13 }}>
          <Text
            numberOfLines={1}
            style={{
              color: "#fff",
              fontSize: 15,
              fontWeight: "800",
              fontFamily: displayFont,
              maxWidth: 128,
              textShadowColor: "rgba(0,0,0,0.42)",
              textShadowRadius: 8,
            }}
          >
            {sectionLabel}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: "rgba(255,255,255,0.68)",
              fontSize: 8,
              fontWeight: "800",
              letterSpacing: 1.5,
              marginTop: 2,
              maxWidth: 142,
            }}
          >
            {sectionMeta}
          </Text>
        </View>
      ) : null}
      {rank ? (
        <View
          style={{
            position: "absolute",
            top: 11,
            left: sectionLabel ? undefined : 11,
            right: sectionLabel ? 11 : undefined,
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: rankBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: rank <= 3 ? "#fff" : t.fgMuted,
              fontWeight: "800",
              fontSize: 13,
            }}
          >
            {rank}
          </Text>
        </View>
      ) : !sectionLabel ? (
        <View style={{ position: "absolute", top: 11, right: 11 }}>
          <Tag>NEW</Tag>
        </View>
      ) : null}
      <View
        style={{
          position: "absolute",
          left: 13,
          right: 13,
          bottom: 13,
          gap: 6,
        }}
      >
        <Text
          style={{
            fontWeight: "800",
            fontSize: 15,
            color: "#FFFFFF",
            textShadowColor: "rgba(0,0,0,0.28)",
            textShadowRadius: 8,
          }}
          numberOfLines={2}
        >
          {pool.title}
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              fontSize: 10,
              color: "rgba(255,255,255,0.72)",
              fontWeight: "600",
            }}
          >
            已售 {fmtCount(pool.soldCount)}
          </Text>
          <Text style={{ fontSize: 13, color: "#FFFFFF", fontWeight: "800" }}>
            {pool.unitPrice.amount}💎
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const MASONRY_H = [212, 258, 196, 244, 228, 204];

function PoolGridCard({
  pool,
  self,
  h,
  sectionLabel,
  onPress,
}: {
  pool: GachaPool;
  self: boolean;
  h: number;
  sectionLabel?: string;
  onPress: () => void;
}) {
  const t = useTokens();
  const limited = pool.tier === "limited";
  return (
    <Pressable
      onPress={onPress}
      style={{
        height: h,
        overflow: "hidden",
        backgroundColor: t.surfaceMuted,
        ...softCardEdge(20),
      }}
    >
      <Image
        source={pool.coverUrl}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={160}
      />
      <LinearGradient
        colors={["transparent", "rgba(5,15,20,0.08)", "rgba(5,15,20,0.92)"]}
        locations={[0.38, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
      <WhiteEdgeWash radius={20} />
      {sectionLabel ? (
        <View style={{ position: "absolute", top: 12, left: 12 }}>
          <Text
            style={{
              color: "#fff",
              fontSize: 15,
              fontWeight: "800",
              fontFamily: displayFont,
              textShadowColor: "rgba(0,0,0,0.42)",
              textShadowRadius: 8,
            }}
          >
            {sectionLabel}
          </Text>
          <Text
            style={{
              color: "rgba(255,255,255,0.68)",
              fontSize: 8,
              fontWeight: "800",
              letterSpacing: 1.4,
              marginTop: 2,
            }}
          >
            ALL COLLECTIONS
          </Text>
        </View>
      ) : null}
      <View style={{ position: "absolute", top: 10, left: 10 }}>
        {!sectionLabel ? (
          <Tag tone={limited ? "dark" : "warm"}>
            {limited ? "限定" : "常驻"}
          </Tag>
        ) : null}
      </View>
      <Text
        style={{
          position: "absolute",
          top: 13,
          right: 12,
          fontSize: 9,
          fontWeight: "800",
          color: "rgba(255,255,255,0.84)",
          letterSpacing: 0.4,
          textShadowColor: "rgba(0,0,0,0.45)",
          textShadowRadius: 5,
        }}
      >
        概率公开
      </Text>
      <View
        style={{
          position: "absolute",
          left: 13,
          right: 13,
          bottom: 13,
          gap: 6,
        }}
      >
        <Text
          style={{ fontWeight: "800", fontSize: 15, color: "#FFFFFF" }}
          numberOfLines={2}
        >
          {pool.title}
        </Text>
        <ShopChip name={pool.shopName} self={self} />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              fontSize: 10,
              color: "rgba(255,255,255,0.7)",
              fontWeight: "600",
            }}
          >
            已售 {fmtCount(pool.soldCount)}
          </Text>
          <PriceText amount={pool.unitPrice.amount} />
        </View>
      </View>
    </Pressable>
  );
}

export default function MallScreen() {
  const t = useTokens();
  const router = useRouter();
  const [selectedTheme, setSelectedTheme] = useState("综合");
  const [browseMode, setBrowseMode] = useState<"theme" | "hall">("theme");
  const [recharge, setRecharge] = useState(false);

  const { data: pools = [] } = useQuery({
    queryKey: ["pools"],
    queryFn: api.getPools,
  });
  const { data: daily } = useQuery({
    queryKey: ["dailyFree"],
    queryFn: api.getDailyFreePool,
  });
  const { data: creators = [] } = useQuery({
    queryKey: ["creators"],
    queryFn: api.getCreators,
  });
  const wallet = useGacha((s) => s.wallet);
  const memberTier = useMembership((s) => s.tier);
  const isMember = memberTier !== "none";
  const freeLeft = useMembership((s) => s.freeDrawsLeft());
  const dailyTotal = useMembership((s) => s.dailyFreeTotal());

  const modelById = new Map<string, Creator["model"]>(
    creators.map((c) => [c.id, c.model]),
  );
  const isSelf = (p: GachaPool) =>
    modelById.get(p.creatorId) === "direct_signed";
  const goPool = (id: string) => router.push(`/pool/${id}` as Href);

  const hot = [...pools].sort((a, b) => b.soldCount - a.soldCount).slice(0, 4);
  const fresh = [...pools]
    .sort((a, b) =>
      b.currentVersion.publishedAt.localeCompare(a.currentVersion.publishedAt),
    )
    .slice(0, 3);
  const ending = pools
    .filter((p) => p.tier === "limited" && p.endsAt)
    .slice(0, 2);
  const filteredPools =
    selectedTheme === "综合"
      ? pools
      : pools.filter((p) => poolThemes(p).has(selectedTheme));
  const shopGroups = Array.from(
    pools.reduce((m, p) => {
      const a = m.get(p.shopName) ?? [];
      a.push(p);
      m.set(p.shopName, a);
      return m;
    }, new Map<string, GachaPool[]>()),
  );
  const heroPool = daily ?? fresh[0] ?? pools[0];

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          {/* 标题与搜索 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              paddingHorizontal: 22,
              paddingTop: 8,
            }}
          >
            <View>
              <Text
                style={{
                  color: t.aqua,
                  fontSize: 10,
                  fontWeight: "800",
                  letterSpacing: 2.2,
                  marginBottom: 3,
                }}
              >
                LUMIO GACHA
              </Text>
              <Text
                style={{
                  fontWeight: "800",
                  fontSize: 27,
                  color: t.fg,
                  fontFamily: displayFont,
                }}
              >
                扭蛋商城
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/notifications" as Href)}
              hitSlop={10}
              style={{ padding: 4 }}
            >
              <Bell color={t.fg} size={20} strokeWidth={2} />
            </Pressable>
          </View>

          <Pressable
            onPress={() => router.push("/search" as Href)}
            style={{
              height: 48,
              marginHorizontal: 22,
              marginTop: 17,
              paddingHorizontal: 17,
              ...softCardEdge(18),
              backgroundColor: "rgba(247,251,253,0.7)",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <Search color={t.fgMuted} size={19} strokeWidth={1.9} />
            <Text style={{ color: t.fgMuted, fontSize: 13, fontWeight: "600" }}>
              搜索奖池、主题或扭蛋馆
            </Text>
          </Pressable>

          {/* 钱包条：去掉白色卡片边框，只保留一条轻量信息带 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginHorizontal: 22,
              marginTop: 11,
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(255,255,255,0.72)",
              borderStyle: "dashed",
            }}
          >
            <Text style={{ fontSize: 15, marginRight: 6 }}>💎</Text>
            <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>
              {wallet.diamonds}
            </Text>
            <View
              style={{
                width: 1,
                height: 14,
                backgroundColor: "rgba(37,60,71,0.16)",
                marginHorizontal: 14,
              }}
            />
            <Text style={{ fontSize: 15, marginRight: 6 }}>🎫</Text>
            <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>
              {wallet.gachaTickets}
            </Text>
            <Text
              onPress={() => setRecharge(true)}
              style={{
                marginLeft: "auto",
                color: t.fgMuted,
                fontWeight: "800",
                fontSize: 11,
              }}
            >
              充值余额 →
            </Text>
          </View>

          {/* 会员入口与每日扭蛋收在一张组合底卡内。 */}
          <GalleryGroup
            style={{ marginHorizontal: 22, marginTop: 12, gap: 10 }}
          >
            <Pressable
              onPress={() => router.push("/membership" as Href)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 4,
                paddingVertical: 2,
              }}
            >
              <Crown size={16} color={t.gold} strokeWidth={2.2} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "800", fontSize: 12, color: t.fg }}>
                  {isMember ? membershipTierLabel[memberTier] : "会员权益"}
                </Text>
                <Text
                  style={{
                    fontSize: 10,
                    color: t.fgMuted,
                    fontWeight: "600",
                    marginTop: 1,
                  }}
                >
                  {isMember
                    ? `今日免费扭蛋剩余 ${freeLeft}/${dailyTotal} 次`
                    : "每日免费扭蛋 · 每月水印/流量券 · 抽卡折扣"}
                </Text>
              </View>
              <ChevronRight size={15} color={t.fgMuted} strokeWidth={2} />
            </Pressable>

            <Pressable
              onPress={() =>
                isMember
                  ? heroPool && goPool(heroPool.id)
                  : router.push("/membership" as Href)
              }
              style={{
                height: 228,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
                ...softCardEdge(18),
              }}
            >
              {heroPool ? (
                <Image
                  source={heroPool.coverUrl}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={180}
                />
              ) : null}
              <LinearGradient
                colors={[
                  "rgba(16,47,59,0.03)",
                  "rgba(7,17,22,0.18)",
                  "rgba(7,17,22,0.9)",
                ]}
                locations={[0, 0.48, 1]}
                style={StyleSheet.absoluteFill}
              />
              <WhiteEdgeWash radius={18} />
              <View style={{ position: "absolute", top: 14, left: 14 }}>
                <Tag>{isMember ? "MEMBER FREE" : "MEMBER ONLY"}</Tag>
              </View>
              <Text
                style={{
                  position: "absolute",
                  top: 18,
                  right: 16,
                  color: "rgba(255,255,255,0.84)",
                  fontSize: 10,
                  fontWeight: "800",
                  letterSpacing: 1.2,
                }}
              >
                今日 {freeLeft}/{dailyTotal}
              </Text>
              <View
                style={{
                  position: "absolute",
                  left: 18,
                  right: 18,
                  bottom: 17,
                }}
              >
                <Text
                  style={{
                    color: "rgba(255,255,255,0.72)",
                    fontSize: 10,
                    fontWeight: "800",
                    letterSpacing: 1.8,
                    marginBottom: 5,
                  }}
                >
                  DAILY CAPSULE
                </Text>
                <Text
                  style={{
                    color: "#FFFFFF",
                    fontWeight: "800",
                    fontSize: 21,
                    fontFamily: displayFont,
                  }}
                  numberOfLines={1}
                >
                  {heroPool?.title ?? "潮光之盒"}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: 7,
                  }}
                >
                  <Text
                    style={{
                      color: "rgba(255,255,255,0.78)",
                      fontSize: 11,
                      fontWeight: "600",
                    }}
                  >
                    {isMember ? "会员每日免费 · 概率公开" : "开通会员即可解锁"}
                  </Text>
                  <Text
                    style={{
                      color: "#FFFFFF",
                      fontSize: 11,
                      fontWeight: "800",
                    }}
                  >
                    {isMember ? "进入奖池 →" : "查看权益 →"}
                  </Text>
                </View>
              </View>
            </Pressable>
          </GalleryGroup>

          {/* 排行榜入口 */}
          <Pressable
            onPress={() => router.push("/ranking?tab=gacha" as Href)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginHorizontal: 22,
              paddingVertical: 15,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(255,255,255,0.72)",
              borderStyle: "dashed",
            }}
          >
            <Text style={{ fontWeight: "800", fontSize: 13, color: t.fg }}>
              本周扭蛋排行榜
            </Text>
            <Text
              style={{
                marginLeft: "auto",
                color: t.fgMuted,
                fontSize: 10,
                fontWeight: "700",
              }}
            >
              看看大家正在抽什么
            </Text>
            <ChevronRight size={15} color={t.fgMuted} strokeWidth={2} />
          </Pressable>

          {/* 热销榜 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 28 }}
            contentContainerStyle={{
              gap: 11,
              paddingHorizontal: 22,
              height: 236,
            }}
          >
            {hot.map((p, i) => (
              <HCard
                key={p.id}
                pool={p}
                rank={i + 1}
                lead={i === 0}
                sectionLabel={i === 0 ? "热销榜" : undefined}
                onPress={() => goPool(p.id)}
              />
            ))}
          </ScrollView>

          {/* 新上新 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 28 }}
            contentContainerStyle={{
              gap: 11,
              paddingHorizontal: 22,
              height: 236,
            }}
          >
            {fresh.map((p, i) => (
              <HCard
                key={p.id}
                pool={p}
                lead={i === 0}
                sectionLabel={i === 0 ? "刚刚上新" : undefined}
                onPress={() => goPool(p.id)}
              />
            ))}
          </ScrollView>

          {/* 限定 · 即将结束 */}
          {ending.length > 0 ? (
            <View
              style={{
                paddingHorizontal: 22,
                marginTop: 28,
                flexDirection: "row",
                gap: 11,
                height: 202,
              }}
            >
              {ending.map((p, index) => (
                <Pressable
                  key={p.id}
                  onPress={() => goPool(p.id)}
                  style={{
                    width:
                      ending.length === 1
                        ? "100%"
                        : index === 0
                          ? "59%"
                          : undefined,
                    flex: ending.length > 1 && index > 0 ? 1 : undefined,
                    height: "100%",
                    overflow: "hidden",
                    backgroundColor: t.surfaceMuted,
                    ...softCardEdge(22),
                  }}
                >
                  <Image
                    source={p.coverUrl}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={160}
                  />
                  <LinearGradient
                    colors={[
                      "rgba(6,16,21,0.02)",
                      "rgba(6,16,21,0.2)",
                      "rgba(6,16,21,0.92)",
                    ]}
                    style={StyleSheet.absoluteFill}
                  />
                  <WhiteEdgeWash radius={22} />
                  {index === 0 ? (
                    <View style={{ position: "absolute", top: 13, left: 14 }}>
                      <Text
                        style={{
                          color: "#fff",
                          fontSize: 15,
                          fontWeight: "800",
                          fontFamily: displayFont,
                          textShadowColor: "rgba(0,0,0,0.42)",
                          textShadowRadius: 8,
                        }}
                      >
                        即将结束
                      </Text>
                      <Text
                        style={{
                          color: "rgba(255,255,255,0.68)",
                          fontSize: 8,
                          fontWeight: "800",
                          letterSpacing: 1.4,
                          marginTop: 2,
                        }}
                      >
                        LAST CHANCE
                      </Text>
                    </View>
                  ) : (
                    <View style={{ position: "absolute", top: 12, left: 12 }}>
                      <Tag tone="dark">LIMITED</Tag>
                    </View>
                  )}
                  <Text
                    style={{
                      position: "absolute",
                      top: 15,
                      right: 14,
                      color: "rgba(255,255,255,0.9)",
                      fontSize: 10,
                      fontWeight: "800",
                      letterSpacing: 0.6,
                    }}
                  >
                    {index === 0 ? "03:12:45" : "03:12"}
                  </Text>
                  <View
                    style={{
                      position: "absolute",
                      left: 16,
                      right: 16,
                      bottom: 15,
                      flexDirection: "row",
                      alignItems: "flex-end",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text
                        style={{
                          color: "rgba(255,255,255,0.7)",
                          fontSize: 9,
                          fontWeight: "800",
                          letterSpacing: 1.4,
                          marginBottom: 4,
                        }}
                      >
                        LIMITED DROP
                      </Text>
                      <Text
                        style={{
                          fontWeight: "800",
                          fontSize: 18,
                          color: "#FFFFFF",
                        }}
                        numberOfLines={1}
                      >
                        {p.title}
                      </Text>
                    </View>
                    <PriceText amount={p.unitPrice.amount} />
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 全部奖池：按题材 / 按扭蛋馆 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 16,
              paddingHorizontal: 22,
              marginTop: 29,
              marginBottom: 12,
              justifyContent: "flex-end",
            }}
          >
            {(
              [
                ["theme", "按题材"],
                ["hall", "按扭蛋馆"],
              ] as const
            ).map(([k, l]) => {
              const on = browseMode === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setBrowseMode(k)}
                  style={{
                    paddingVertical: 5,
                    borderBottomWidth: on ? 2 : 0,
                    borderBottomColor: t.fg,
                  }}
                >
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 12,
                      color: on ? t.fg : t.fgMuted,
                    }}
                  >
                    {l}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {browseMode === "theme" ? (
            <>
              {/* 题材 chips */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  gap: 4,
                  paddingHorizontal: 22,
                  paddingBottom: 14,
                }}
              >
                {THEMES.map((c) => {
                  const on = c === selectedTheme;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => setSelectedTheme(c)}
                      style={{
                        height: 34,
                        paddingHorizontal: 14,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 18,
                        backgroundColor: on
                          ? "rgba(247,251,253,0.76)"
                          : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: on ? "800" : "700",
                          fontSize: 12,
                          color: on ? t.fg : t.fgMuted,
                        }}
                      >
                        {c}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {filteredPools.length === 0 ? (
                <View style={{ padding: 40, alignItems: "center" }}>
                  <Text
                    style={{
                      color: t.fgMuted,
                      fontWeight: "700",
                      fontSize: 13,
                    }}
                  >
                    该题材暂无奖池
                  </Text>
                </View>
              ) : (
                <View
                  style={{
                    flexDirection: "row",
                    paddingHorizontal: 22,
                    gap: 10,
                  }}
                >
                  {[0, 1].map((col) => (
                    <View key={col} style={{ flex: 1, gap: 10 }}>
                      {filteredPools
                        .filter((_, i) => i % 2 === col)
                        .map((p, i) => (
                          <PoolGridCard
                            key={p.id}
                            pool={p}
                            self={isSelf(p)}
                            h={MASONRY_H[(i * 2 + col) % MASONRY_H.length]}
                            sectionLabel={
                              col === 0 && i === 0 ? "全部奖池" : undefined
                            }
                            onPress={() => goPool(p.id)}
                          />
                        ))}
                    </View>
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={{ gap: 22 }}>
              {shopGroups.map(([shop, list]) => (
                <View key={shop}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{
                      gap: 11,
                      paddingHorizontal: 22,
                      height: 236,
                    }}
                  >
                    {list.map((p, index) => (
                      <HCard
                        key={p.id}
                        pool={p}
                        lead={index === 0}
                        sectionLabel={index === 0 ? shop : undefined}
                        sectionMeta={
                          index === 0
                            ? `${isSelf(list[0]) ? "LUMIO 自营" : "入驻创作者"} · ${list.length} 个奖池`
                            : undefined
                        }
                        onPress={() => goPool(p.id)}
                      />
                    ))}
                  </ScrollView>
                </View>
              ))}
            </View>
          )}
        </SafeAreaView>
      </ScrollView>
      <RechargeSheet visible={recharge} onClose={() => setRecharge(false)} />
    </View>
  );
}
