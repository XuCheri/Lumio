import { useEffect, useRef, useState, type ReactNode } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Gift,
  Heart,
  Stamp,
} from "lucide-react-native";

import { WinnerBroadcast } from "@/components/gacha-machine";
import { PoolGallery, type GalleryItem } from "@/components/pool-gallery";
import { SceneBackground } from "@/components/scene-bg";
import { api } from "@/lib/api";
import { ConfirmModal } from "@/components/confirm-modal";
import { RechargeSheet } from "@/components/recharge-sheet";
import { WhiteEdgeWash } from "@/components/ui";
import { useAuthGuard } from "@/lib/auth-guard";
import { performDraw } from "@/lib/draw-flow";
import { USE_REAL_API } from "@/lib/http";
import {
  usePoolProgress,
  useWalletBalance,
  useMembershipStatus,
} from "@/hooks/use-account";
import { gachaDetailImages } from "@/lib/gacha-assets";
import { usePoolCollection } from "@/hooks/use-pool-collections";
import { useCollections } from "@/store/collections";
import { splitCostQty, useGacha, type DrawKind } from "@/store/gacha";
import { LinearGradient } from "expo-linear-gradient";

import {
  displayFont,
  gradients,
  imageCardEdge,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import type { CurrencyKind, GachaItem } from "@lumio/shared";

const INK = "#091116";

function fmtCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}
const ratePct = (rate: number) =>
  (rate * 100).toFixed(1).replace(/\.0$/, "") + "%";
const cur = (c: CurrencyKind) =>
  c === "diamond" ? "💎" : c === "gacha_ticket" ? "🎫" : "¥";
function priceLabel(amount: number, qty: number, c: CurrencyKind) {
  return amount === 0 ? "免费" : `${amount * qty}${cur(c)}`;
}

// 相关推荐（mock，内容后续接真实「猜你喜欢」）
const RELATED = [
  { label: "古风情头", img: gachaDetailImages.related[0] },
  { label: "甜甜恋爱", img: gachaDetailImages.related[1] },
  { label: "情绪女头", img: gachaDetailImages.related[2] },
  { label: "天使主题", img: gachaDetailImages.related[3] },
];

function RelatedRow() {
  const t = useTokens();
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          style={{
            fontWeight: "800",
            fontSize: 15,
            fontFamily: displayFont,
            color: t.fg,
          }}
        >
          相关推荐
        </Text>
        <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>
          全部 ›
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 14 }}>
        {RELATED.map((r) => (
          <View
            key={r.label}
            style={{
              width: 62,
              height: 62,
              borderRadius: 31,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.72)",
            }}
          >
            <Image
              source={r.img}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              transition={140}
            />
            <LinearGradient
              colors={imageTitleWashColors}
              locations={[0.56, 0.8, 1]}
              style={{
                position: "absolute",
                inset: 0,
                justifyContent: "flex-end",
                padding: 6,
              }}
            >
              <WhiteEdgeWash radius={31} />
              <View
                style={{
                  alignSelf: "flex-start",
                  maxWidth: "100%",
                  ...imageTextBubbleCompact,
                  paddingHorizontal: 2,
                  paddingVertical: 1,
                }}
              >
                <Text
                  style={{
                    fontSize: 8.5,
                    color: imageTitleMuted,
                    fontWeight: "800",
                    textAlign: "center",
                  }}
                  numberOfLines={1}
                >
                  {r.label}
                </Text>
              </View>
            </LinearGradient>
          </View>
        ))}
      </View>
    </View>
  );
}

const INFO_ITEMS: { label: string; doc?: string }[] = [
  { label: "多款配色" },
  { label: "支持防伪暗水印", doc: "watermark" },
  { label: "使用说明", doc: "usage" },
  { label: "版权说明", doc: "copyright" },
];

// 该套赠品 / 贴纸（mock，后续接真实套系数据）
const SET_GIFTS = [
  { label: "秀图赠", img: gachaDetailImages.gifts[0] },
  { label: "抱盒赠", img: gachaDetailImages.gifts[1] },
  { label: "抱盒赠 L2D", img: gachaDetailImages.gifts[2] },
  { label: "抱盒赠 L2D", img: gachaDetailImages.gifts[3] },
  { label: "抱盒赠", img: gachaDetailImages.gifts[4] },
];
const SET_STICKERS = [
  { label: "男生贴纸", img: gachaDetailImages.stickers[0] },
  { label: "女生贴纸", img: gachaDetailImages.stickers[1] },
  { label: "限定贴纸", img: gachaDetailImages.stickers[2] },
  { label: "情侣贴纸", img: gachaDetailImages.stickers[3] },
];

function RoundBtn({
  children,
  onPress,
  label,
  disabled = false,
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: "rgba(255,255,255,0.18)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </Pressable>
  );
}

/** 概率画廊里的一张奖品卡 */
function PrizeCard({
  item,
  h,
  tier,
  stock,
}: {
  item: GachaItem;
  h: number;
  tier: "hidden" | "rare" | "normal";
  stock?: number;
}) {
  const radius = tier === "hidden" ? 22 : tier === "rare" ? 18 : 15;
  const badgeBg =
    tier === "hidden"
      ? "rgba(244,201,93,0.95)"
      : tier === "rare"
        ? "#80C7DE"
        : "rgba(138,122,166,0.9)";
  const badge =
    tier === "hidden"
      ? `隐藏 ${ratePct(item.rate)} · 剩余${stock ?? item.remainingStock}`
      : tier === "rare"
        ? `稀有 ${ratePct(item.rate)}`
        : ratePct(item.rate);
  return (
    <View
      style={[
        {
          overflow: "hidden",
          backgroundColor: "transparent",
          ...imageCardEdge(radius),
        },
      ]}
    >
      <View style={{ height: h }}>
        <Image
          source={item.thumbUrl}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={160}
        />
      </View>
      <WhiteEdgeWash radius={radius} />
      <View
        style={{
          position: "absolute",
          left: 6,
          right: 6,
          bottom: 6,
        }}
      >
        <View
          style={{
            alignSelf: "flex-start",
            maxWidth: "100%",
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            ...imageTextBubbleCompact,
            paddingHorizontal: tier === "normal" ? 7 : 12,
            paddingVertical: tier === "normal" ? 5 : 9,
          }}
        >
          <Text
            style={{
              fontWeight: "800",
              fontFamily: displayFont,
              fontSize: tier === "hidden" ? 15 : tier === "rare" ? 13 : 10,
              color: imageTitleInk,
              flexShrink: 1,
            }}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          <Text style={{ color: imageTitleInk, fontSize: 10, flexShrink: 1 }}>
            {item.artists?.map((a) => a.displayName).join("、") || "署名待补录"}
          </Text>
          <View
            style={{
              backgroundColor: badgeBg,
              paddingHorizontal: tier === "normal" ? 5 : 9,
              paddingVertical: tier === "normal" ? 1.5 : 3,
              borderRadius: 8,
            }}
          >
            <Text
              style={{
                fontSize: tier === "normal" ? 8 : tier === "hidden" ? 11 : 9.5,
                fontWeight: "800",
                color: "#fff",
              }}
            >
              {badge}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function DrawBtn({
  label,
  sub,
  kind,
  onPress,
}: {
  label: string;
  sub: string;
  kind: "minor" | "main" | "box";
  onPress: () => void;
}) {
  const t = useTokens();
  // 交易动作仍需明确，但不再套独立实体卡：次操作轻透，主操作近黑。
  if (kind === "minor") {
    return (
      <Pressable
        onPress={onPress}
        style={{
          flex: 1,
          borderRadius: 17,
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: 11,
          backgroundColor: "rgba(255,255,255,0.34)",
        }}
      >
        <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>
          {label}
        </Text>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "700",
            color: t.fgMuted,
            marginTop: 1,
          }}
        >
          {sub}
        </Text>
      </Pressable>
    );
  }
  if (kind === "main") {
    return (
      <Pressable
        onPress={onPress}
        style={{
          flex: 1,
          borderRadius: 17,
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: 11,
          backgroundColor: INK,
        }}
      >
        <Text style={{ fontWeight: "800", fontSize: 15, color: "#fff" }}>
          {label}
        </Text>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "700",
            color: "rgba(255,255,255,0.78)",
            marginTop: 1,
          }}
        >
          {sub}
        </Text>
      </Pressable>
    );
  }
  return (
    <LinearGradient
      colors={gradients.gold}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ flex: 1, borderRadius: 17, opacity: 0.88 }}
    >
      <Pressable
        onPress={onPress}
        style={{
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: 11,
        }}
      >
        <Text style={{ fontWeight: "800", fontSize: 15, color: "#6b4a10" }}>
          {label}
        </Text>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "700",
            color: "rgba(107,74,16,0.78)",
            marginTop: 1,
          }}
        >
          {sub}
        </Text>
      </Pressable>
    </LinearGradient>
  );
}

export default function PoolDetailScreen() {
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { data: pool } = useQuery({
    queryKey: ["pool", id],
    queryFn: () => api.getPool(String(id)),
  });
  const { data: creators = [] } = useQuery({
    queryKey: ["creators"],
    queryFn: api.getCreators,
  });
  const wallet = useWalletBalance();
  const localRuntime = useGacha((s) => (pool ? s.pools[pool.id] : undefined));
  const progressQuery = usePoolProgress(pool?.id);
  const [toast, setToast] = useState("");
  const [boxConfirm, setBoxConfirm] = useState(false);
  const [recharge, setRecharge] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const creator = creators.find((c) => c.id === pool?.creatorId);
  const self = pool?.merchant
    ? pool.merchant.kind === "self_operated"
    : creator?.model === "direct_signed";

  const items = pool?.currentVersion.items ?? [];
  const hidden = items.filter((i) => i.rarity === "hidden");
  const rare = items.filter((i) => i.rarity === "rare");
  const normal = items.filter((i) => i.rarity === "normal");
  const c = pool?.unitPrice.currency ?? "diamond";
  const amount = pool?.unitPrice.amount ?? 0;
  const collected = USE_REAL_API
    ? (progressQuery.data?.collectedCount ?? pool?.collectedCount ?? 0)
    : (localRuntime?.collectedCount ?? pool?.collectedCount ?? 0);
  const isFreePool = !!pool && amount === 0 && !pool.boundOnly;
  const freeLeft = useMembershipStatus().dailyFreeLeft;
  // 抱盒报价：按在库款数 + 扭蛋券自动抵扣拆分（与 store 实际扣费一致）
  const inStockCount = USE_REAL_API
    ? items.filter((it) => it.remainingStock > 0).length
    : localRuntime
      ? items.filter((it) => (localRuntime.stock[it.id] ?? 0) > 0).length
      : items.length;
  const boxCost = pool
    ? splitCostQty(pool, inStockCount, wallet)
    : { diamonds: 0, tickets: 0 };
  const boxCostLine =
    boxCost.diamonds > 0 && boxCost.tickets > 0
      ? `${boxCost.diamonds} 钻 + ${boxCost.tickets} 张扭蛋券（自动抵扣）`
      : boxCost.diamonds > 0
        ? `${boxCost.diamonds} 钻`
        : `${boxCost.tickets} 张扭蛋券`;

  const galleryItems: GalleryItem[] = items.map((it) => ({
    thumbUrl: it.thumbUrl,
    name: `${it.name} · 画师：${it.artists?.map((a) => a.displayName).join("、") || "署名待补录"}`,
    tag:
      it.rarity === "hidden"
        ? "隐藏款"
        : it.rarity === "rare"
          ? "稀有"
          : undefined,
    tagBg: it.rarity === "hidden" ? t.gold : t.violet,
  }));

  const recordView = useCollections((s) => s.recordView);
  const toggleFavorite = useCollections((s) => s.toggleFavorite);
  const localFav = useCollections((s) =>
    pool ? s.favorites.includes(pool.id) : false,
  );
  const collection = usePoolCollection(pool?.id);
  const fav = USE_REAL_API ? collection.favorite : localFav;
  const favoriteLabel = collection.mutation.attempt
    ? collection.mutation.attempt.favorite
      ? "重试收藏"
      : "重试取消收藏"
    : fav
      ? "取消收藏"
      : "收藏奖池";
  useEffect(() => {
    if (!USE_REAL_API && pool?.id) recordView(pool.id);
  }, [pool?.id, recordView]);

  function showToast(m: string) {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }
  // 真实抽卡在导航前执行（见 lib/draw-flow），/draw/[id] 只播动画展示结果
  const goDraw = async (kind: DrawKind) => {
    if (!pool || drawing) return;
    setDrawing(true);
    showToast("抽取中…");
    try {
      const r = await performDraw(pool, kind);
      if (!r.ok) {
        showToast(r.reason);
        if (r.action === "membership") router.push("/membership" as Href);
        else if (r.action === "bond") router.push("/bond" as Href);
        return;
      }
      setToast("");
      router.push({ pathname: "/draw/[id]", params: { id: pool.id } });
    } finally {
      setDrawing(false);
    }
  };

  const onDraw = (kind: DrawKind) =>
    guard({
      run: () => {
        if (!pool) return;
        // 抱盒是大额消费，先弹确认（免费池无抱盒）
        if (kind === "box" && pool.unitPrice.amount > 0) {
          setBoxConfirm(true);
          return;
        }
        goDraw(kind);
      },
    });

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      {USE_REAL_API &&
      (collection.error ||
        collection.mutation.error ||
        collection.viewError) ? (
        <View style={{ padding: 12, backgroundColor: t.surfaceMuted }}>
          <Text accessibilityRole="alert" style={{ color: t.danger }}>
            {collection.mutation.error ||
              collection.error?.message ||
              collection.viewError}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="刷新收藏状态"
            disabled={collection.mutation.busy}
            onPress={() => void collection.refresh()}
            style={{ paddingVertical: 8 }}
          >
            <Text style={{ color: t.aqua }}>刷新收藏状态</Text>
          </Pressable>
          {collection.viewError ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="重试同步浏览记录"
              onPress={() => void collection.recordView()}
              style={{ paddingVertical: 8 }}
            >
              <Text style={{ color: t.aqua }}>重试同步浏览记录</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView
        stickyHeaderIndices={[0]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 72 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 常驻店铺头条（滚动时固定在顶部）：返回 + 店铺（点进店）+ 关注 */}
        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.4)",
          }}
        >
          <SafeAreaView edges={["top"]}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 22,
                height: 54,
              }}
            >
              <RoundBtn
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace("/mall")
                }
              >
                <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
              </RoundBtn>
              <Pressable
                onPress={() =>
                  pool &&
                  router.push(
                    `/shop/${pool.merchant?.id ?? pool.creatorId}` as Href,
                  )
                }
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 9,
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: "rgba(255,255,255,0.38)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{ color: t.aqua, fontWeight: "900", fontSize: 14 }}
                  >
                    {pool?.shopName.charAt(0) ?? "光"}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Text
                      style={{ fontWeight: "800", fontSize: 14, color: t.fg }}
                      numberOfLines={1}
                    >
                      {pool?.shopName ?? "光与水官方"}
                    </Text>
                    {pool ? (
                      <View
                        style={{
                          paddingLeft: 3,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: "800",
                            color: t.fgMuted,
                          }}
                        >
                          {self ? "自营" : "入驻"}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={{
                      fontSize: 10.5,
                      color: t.fgMuted,
                      fontWeight: "600",
                      marginTop: 1,
                    }}
                  >
                    {pool?.merchant
                      ? "查看商家奖池"
                      : `查看作品 · 粉丝 ${fmtCount(creator?.followerCount ?? 0)}`}
                  </Text>
                </View>
              </Pressable>
              <RoundBtn
                label={favoriteLabel}
                disabled={
                  !pool ||
                  (USE_REAL_API &&
                    (!collection.account.ready ||
                      collection.mutation.busy ||
                      (collection.account.enabled &&
                        (collection.isPending || !!collection.error))))
                }
                onPress={() => {
                  if (!pool) return;
                  if (!USE_REAL_API) {
                    toggleFavorite(pool.id);
                    return;
                  }
                  guard({
                    run: () =>
                      collection.mutation.setFavorite(
                        pool.id,
                        collection.mutation.attempt?.favorite ?? !fav,
                      ),
                  });
                }}
              >
                <Heart
                  size={19}
                  color={fav ? t.danger : t.fg}
                  fill={fav ? t.danger : "transparent"}
                  strokeWidth={2.2}
                />
              </RoundBtn>
              <Pressable
                onPress={() =>
                  guard({
                    run: () => {
                      /* TODO: 关注 */
                    },
                  })
                }
                style={{
                  height: 34,
                  paddingHorizontal: 8,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{ color: t.aqua, fontWeight: "900", fontSize: 12.5 }}
                >
                  + 关注
                </Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </View>

        {pool ? (
          <>
            {!USE_REAL_API && <WinnerBroadcast />}
            <View style={{ paddingTop: 6 }}>
              <PoolGallery items={galleryItems} />
            </View>

            {/* 抽法：免费池只有单抽（1 次配额 = 1 抽）；其余 抱盒 / 扭一次 / 五连 */}
            {isFreePool ? (
              <View style={{ marginHorizontal: 22, marginTop: 14 }}>
                <DrawBtn
                  label="免费扭一次"
                  sub={`会员今日剩余 ${freeLeft} 次`}
                  kind="main"
                  onPress={() => onDraw("single")}
                />
              </View>
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                  marginHorizontal: 22,
                  marginTop: 14,
                }}
              >
                <DrawBtn
                  label="抱盒"
                  sub="整盒收齐"
                  kind="box"
                  onPress={() => onDraw("box")}
                />
                <DrawBtn
                  label="扭一次"
                  sub={priceLabel(amount, 1, c)}
                  kind="minor"
                  onPress={() => onDraw("single")}
                />
                <DrawBtn
                  label="五连"
                  sub={priceLabel(amount, 5, c)}
                  kind="main"
                  onPress={() => onDraw("five")}
                />
              </View>
            )}
            {c === "diamond" && amount > 0 && wallet.gachaTickets > 0 ? (
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "700",
                  color: t.fgMuted,
                  paddingHorizontal: 22,
                  paddingTop: 8,
                }}
              >
                🎫 持有 {wallet.gachaTickets} 张扭蛋券，抽卡自动抵扣（1 券 = 1
                抽）
              </Text>
            ) : null}

            <View
              style={{
                marginHorizontal: 22,
                marginTop: 22,
                padding: 18,
                gap: 18,
                backgroundColor: "rgba(255,255,255,0.26)",
                ...softCardEdge(23),
              }}
            >
              {/* 标题 + 信息行（信息项内容后续接入，暂不可点） */}
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    fontWeight: "800",
                    fontSize: 22,
                    fontFamily: displayFont,
                    color: t.fg,
                  }}
                >
                  {pool.title}
                </Text>
                <Text
                  style={{ color: t.fgMuted, fontSize: 12, marginVertical: 8 }}
                >
                  参与画师：
                  {pool.artists?.map((a) => a.displayName).join("、") ||
                    "署名待补录"}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                  }}
                >
                  {INFO_ITEMS.map((it, i) => (
                    <View
                      key={it.label}
                      style={{ flexDirection: "row", alignItems: "center" }}
                    >
                      {i > 0 ? (
                        <View
                          style={{
                            width: 1,
                            height: 11,
                            backgroundColor: t.border,
                            marginHorizontal: 9,
                          }}
                        />
                      ) : null}
                      {it.doc ? (
                        <Pressable
                          onPress={() =>
                            router.push(`/legal/${it.doc}` as Href)
                          }
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              color: t.aqua,
                              fontWeight: "700",
                            }}
                          >
                            {it.label}
                          </Text>
                        </Pressable>
                      ) : (
                        <Text
                          style={{
                            fontSize: 12,
                            color: t.fgMuted,
                            fontWeight: "700",
                          }}
                        >
                          {it.label}
                        </Text>
                      )}
                    </View>
                  ))}
                </View>
              </View>

              {/* 池信息 chips */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {pool.tier === "limited" ? (
                  <View
                    style={{
                      paddingRight: 2,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "800",
                        color: t.fgMuted,
                      }}
                    >
                      限定
                    </Text>
                  </View>
                ) : null}
                {pool.endsAt ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Clock size={13} color={t.gold} strokeWidth={2.4} />
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "700",
                        color: "#A8741A",
                      }}
                    >
                      距结束 1天12小时
                    </Text>
                  </View>
                ) : null}
                <View style={{ paddingRight: 2 }}>
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "700",
                      color: t.fgMuted,
                    }}
                  >
                    已售 {fmtCount(pool.soldCount)}
                  </Text>
                </View>
                <View style={{ paddingRight: 2 }}>
                  <Text
                    style={{ fontSize: 11.5, fontWeight: "700", color: t.aqua }}
                  >
                    收集 {collected}/{pool.collectionTotal}
                  </Text>
                </View>
              </View>

              {/* 保底 + 官配水印（同一排：左保底，右官配水印） */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                {pool.currentVersion.pityEvery ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      minWidth: 0,
                      flexShrink: 1,
                    }}
                  >
                    <Text style={{ fontSize: 13 }}>🌟</Text>
                    <Text
                      style={{
                        fontSize: 12.5,
                        color: "#A8741A",
                        fontWeight: "800",
                      }}
                      numberOfLines={1}
                    >
                      每 {pool.currentVersion.pityEvery} 抽必出稀有或隐藏
                    </Text>
                  </View>
                ) : (
                  <View />
                )}
                {!USE_REAL_API && (
                  <Pressable
                    onPress={() => router.push("/watermark-series" as Href)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      flexShrink: 0,
                      paddingVertical: 4,
                    }}
                  >
                    <Stamp size={14} color={t.aqua} strokeWidth={2.3} />
                    <Text
                      style={{
                        fontWeight: "800",
                        fontSize: 12.5,
                        color: t.aqua,
                      }}
                    >
                      官配水印
                    </Text>
                    <ChevronRight size={15} color={t.aqua} strokeWidth={2.3} />
                  </Pressable>
                )}
              </View>

              {!USE_REAL_API && (
                <>
                  {/* 秀图福利入口 */}
                  <Pressable
                    onPress={() => router.push("/showcase" as Href)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      borderTopWidth: 0.7,
                      borderStyle: "dashed",
                      borderColor: t.glassBorder,
                      paddingHorizontal: 0,
                      paddingVertical: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 10,
                        backgroundColor: "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Gift size={17} color={t.aqua} strokeWidth={2.2} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{ fontWeight: "800", fontSize: 14, color: t.fg }}
                      >
                        秀图福利 · 领福利图与赠钻
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          color: t.fgMuted,
                          fontWeight: "600",
                          marginTop: 1,
                        }}
                      >
                        秀出已购头像即可领取
                      </Text>
                    </View>
                    <ChevronRight
                      size={18}
                      color={t.fgMuted}
                      strokeWidth={2.2}
                    />
                  </Pressable>

                  {/* 相关推荐 */}
                  <RelatedRow />

                  {/* 该套头像赠品 */}
                  <View style={{ gap: 10 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Text style={{ fontSize: 16 }}>🎁</Text>
                      <Text
                        style={{
                          fontWeight: "800",
                          fontSize: 16,
                          fontFamily: displayFont,
                          color: t.fg,
                        }}
                      >
                        该套头像赠品（{SET_GIFTS.length}）
                      </Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 10 }}
                    >
                      {SET_GIFTS.map((g, i) => (
                        <View
                          key={i}
                          style={{
                            width: 78,
                            height: 98,
                            overflow: "hidden",
                            ...imageCardEdge(12),
                          }}
                        >
                          <Image
                            source={g.img}
                            style={{ width: "100%", height: "100%" }}
                            contentFit="cover"
                            transition={140}
                          />
                          <LinearGradient
                            colors={imageTitleWashColors}
                            locations={[0.56, 0.8, 1]}
                            style={{
                              position: "absolute",
                              inset: 0,
                              justifyContent: "flex-end",
                              padding: 7,
                            }}
                          >
                            <WhiteEdgeWash radius={12} />
                            <View
                              style={{
                                alignSelf: "flex-start",
                                maxWidth: "100%",
                                ...imageTextBubbleCompact,
                                paddingHorizontal: 3,
                                paddingVertical: 2,
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 9.5,
                                  color: imageTitleInk,
                                  fontWeight: "800",
                                  textAlign: "center",
                                }}
                                numberOfLines={1}
                              >
                                {g.label}
                              </Text>
                            </View>
                          </LinearGradient>
                        </View>
                      ))}
                    </ScrollView>
                    <Text
                      style={{
                        fontSize: 11.5,
                        color: t.fgMuted,
                        fontWeight: "600",
                      }}
                    >
                      购买全套 / 抱盒赠送以上奖励，秀图另赠「秀图赠」福利图。
                    </Text>
                  </View>

                  {/* 该套头像贴纸 */}
                  <View style={{ gap: 10 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Text style={{ fontSize: 16 }}>🧷</Text>
                      <Text
                        style={{
                          fontWeight: "800",
                          fontSize: 16,
                          fontFamily: displayFont,
                          color: t.fg,
                        }}
                      >
                        该套头像贴纸
                      </Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 10 }}
                    >
                      {SET_STICKERS.map((s, i) => (
                        <View
                          key={i}
                          style={{
                            width: 78,
                            height: 78,
                            overflow: "hidden",
                            ...imageCardEdge(12),
                          }}
                        >
                          <Image
                            source={s.img}
                            style={{ width: "100%", height: "100%" }}
                            contentFit="cover"
                            transition={140}
                          />
                          <LinearGradient
                            colors={imageTitleWashColors}
                            locations={[0.56, 0.8, 1]}
                            style={{
                              position: "absolute",
                              inset: 0,
                              justifyContent: "flex-end",
                              padding: 7,
                            }}
                          >
                            <WhiteEdgeWash radius={12} />
                            <View
                              style={{
                                alignSelf: "flex-start",
                                maxWidth: "100%",
                                ...imageTextBubbleCompact,
                                paddingHorizontal: 3,
                                paddingVertical: 2,
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 9.5,
                                  color: imageTitleInk,
                                  fontWeight: "800",
                                  textAlign: "center",
                                }}
                                numberOfLines={1}
                              >
                                {s.label}
                              </Text>
                            </View>
                          </LinearGradient>
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                </>
              )}
              {/* 奖品一览 */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginTop: 8,
                }}
              >
                <Text
                  style={{
                    fontWeight: "800",
                    fontSize: 17,
                    fontFamily: displayFont,
                    color: t.fg,
                  }}
                >
                  奖品一览 · 概率公开
                </Text>
                <View
                  style={{
                    backgroundColor: t.gold + "22",
                    paddingHorizontal: 11,
                    paddingVertical: 4,
                    borderRadius: 12,
                  }}
                >
                  <Text
                    style={{ fontSize: 11, fontWeight: "800", color: t.gold }}
                  >
                    全公开
                  </Text>
                </View>
              </View>

              {hidden.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text
                    style={{ fontSize: 12, fontWeight: "800", color: t.gold }}
                  >
                    ✨ 隐藏款
                  </Text>
                  {hidden.map((i) => (
                    <PrizeCard
                      key={i.id}
                      item={i}
                      h={200}
                      tier="hidden"
                      stock={localRuntime?.stock[i.id]}
                    />
                  ))}
                </View>
              ) : null}

              {rare.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text
                    style={{ fontSize: 12, fontWeight: "800", color: t.violet }}
                  >
                    稀有
                  </Text>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                  >
                    {rare.map((i) => (
                      <View key={i.id} style={{ width: "47.5%" }}>
                        <PrizeCard item={i} h={150} tier="rare" />
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {normal.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: t.fgMuted,
                    }}
                  >
                    常规
                  </Text>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}
                  >
                    {normal.map((i) => (
                      <View key={i.id} style={{ width: "31.5%" }}>
                        <PrizeCard item={i} h={104} tier="normal" />
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              <Text
                style={{
                  fontSize: 11.5,
                  color: t.fgMuted,
                  fontWeight: "600",
                  marginTop: 2,
                }}
              >
                重复款可兑换{" "}
                <Text style={{ color: t.violet, fontWeight: "800" }}>
                  6 枚光屑
                </Text>
              </Text>

              {/* 钱包 */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  borderTopWidth: 0.7,
                  borderStyle: "dashed",
                  borderColor: t.glassBorder,
                  paddingHorizontal: 0,
                  paddingVertical: 12,
                  marginTop: 2,
                }}
              >
                <Text style={{ fontSize: 15, marginRight: 6 }}>💎</Text>
                <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>
                  {wallet.diamonds}
                </Text>
                <View
                  style={{
                    width: 1,
                    height: 16,
                    backgroundColor: t.border,
                    marginHorizontal: 14,
                  }}
                />
                <Text style={{ fontSize: 15, marginRight: 6 }}>🎫</Text>
                <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>
                  {wallet.gachaTickets}
                </Text>
                <Text
                  onPress={() =>
                    guard({
                      run: () => setRecharge(true),
                    })
                  }
                  style={{
                    marginLeft: "auto",
                    color: t.aqua,
                    fontWeight: "800",
                    fontSize: 13,
                  }}
                >
                  充值
                </Text>
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>

      {toast ? (
        <View
          style={{
            position: "absolute",
            bottom: insets.bottom + 40,
            left: 0,
            right: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              backgroundColor: INK,
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 16,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
              {toast}
            </Text>
          </View>
        </View>
      ) : null}

      {/* 抱盒确认 */}
      <ConfirmModal
        visible={boxConfirm}
        title="抱盒 · 整盒收齐"
        message={`整盒共 ${inStockCount} 款在售，应付 ${boxCostLine}。确认后一次性收齐全部在售款式${inStockCount < items.length ? "（部分款式已售罄）" : "（含隐藏款）"}，确认抱走？`}
        confirmLabel="确认抱盒"
        onConfirm={() => {
          setBoxConfirm(false);
          void goDraw("box");
        }}
        onCancel={() => setBoxConfirm(false)}
      />
      <RechargeSheet visible={recharge} onClose={() => setRecharge(false)} />
    </View>
  );
}
