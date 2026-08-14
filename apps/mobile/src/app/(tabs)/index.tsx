import { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, Lightbulb, Search } from "lucide-react-native";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { GalleryGroup, Screen, WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { currentEvent } from "@/lib/events";
import { gachaDetailImages } from "@/lib/gacha-assets";
import { useCommunity } from "@/store/community";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  useTokens,
} from "@/theme/tokens";

const GRID_GAP = 10;
const USE_NATIVE_DRIVER = Platform.OS !== "web";

type CreatorCarouselItem = {
  key: string;
  creatorId?: string;
  image: string;
  title: string;
  meta?: string;
};

function CreatorCarouselTile({
  items,
  onPress,
  style,
}: {
  items: CreatorCarouselItem[];
  onPress: (item: CreatorCarouselItem) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [opacity] = useState(() => new Animated.Value(1));
  const [translateX] = useState(() => new Animated.Value(0));
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);
  const frameRef = useRef<number | null>(null);
  const itemCount = items.length;
  const resolvedIndex = itemCount > 0 ? activeIndex % itemCount : 0;
  const active = items[resolvedIndex];

  useEffect(() => {
    opacity.setValue(1);
    translateX.setValue(0);

    if (itemCount < 2) return;

    const timer = setInterval(() => {
      const exit = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(translateX, {
          toValue: -10,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]);
      animationRef.current = exit;
      exit.start(({ finished }) => {
        if (!finished) return;

        setActiveIndex((current) => (current + 1) % itemCount);
        translateX.setValue(12);
        frameRef.current = requestAnimationFrame(() => {
          const enter = Animated.parallel([
            Animated.timing(opacity, {
              toValue: 1,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(translateX, {
              toValue: 0,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]);
          animationRef.current = enter;
          enter.start(() => {
            animationRef.current = null;
          });
        });
      });
    }, 3400);

    return () => {
      clearInterval(timer);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      animationRef.current?.stop();
      animationRef.current = null;
      opacity.stopAnimation();
      translateX.stopAnimation();
    };
  }, [itemCount, opacity, translateX]);

  if (!active) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`画师上新，${active.title}${active.meta ? `，${active.meta}` : ""}`}
      testID="home-fresh-creator-carousel"
      onPress={() => onPress(active)}
      style={({ pressed }) => [
        {
          ...imageCardEdge(16),
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.2)",
          opacity: pressed ? 0.84 : 1,
        },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { opacity, transform: [{ translateX }] },
        ]}
      >
        <Image
          source={active.image}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
        <WhiteEdgeWash radius={16} />
        <View
          style={{
            position: "absolute",
            left: 10,
            right: 62,
            bottom: 9,
          }}
        >
          <View
            style={{
              ...imageTextBubbleCompact,
              alignSelf: "flex-start",
              maxWidth: "100%",
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                color: imageTitleMuted,
                fontSize: 7.5,
                fontWeight: "800",
                letterSpacing: 0.8,
              }}
            >
              画师上新 · {String(resolvedIndex + 1).padStart(2, "0")}/
              {String(itemCount).padStart(2, "0")}
            </Text>
            <Text
              testID="home-fresh-creator-name"
              numberOfLines={1}
              style={{
                color: imageTitleInk,
                fontSize: 11.5,
                lineHeight: 14,
                fontWeight: "900",
                fontFamily: displayFont,
                marginTop: 2,
              }}
            >
              {active.title}
            </Text>
          </View>
        </View>
      </Animated.View>

      {itemCount > 1 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            right: 9,
            bottom: 8,
            width: 48,
            height: 2,
            borderRadius: 2,
            overflow: "hidden",
            backgroundColor: "rgba(48,82,95,0.18)",
          }}
        >
          <View
            style={{
              position: "absolute",
              left: `${(resolvedIndex / itemCount) * 100}%`,
              width: `${100 / itemCount}%`,
              height: "100%",
              borderRadius: 2,
              backgroundColor: "rgba(48,82,95,0.68)",
            }}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

function ArtworkTile({
  image,
  kicker,
  title,
  onPress,
  style,
  compact = false,
}: {
  image: string;
  kicker: string;
  title: string;
  meta?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const radius = compact ? 16 : 20;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          ...imageCardEdge(radius),
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.2)",
          opacity: pressed ? 0.84 : 1,
        },
        style,
      ]}
    >
      <Image
        source={image}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={160}
      />
      <LinearGradient
        colors={imageTitleWashColors}
        locations={[0.58, 0.82, 1]}
        style={StyleSheet.absoluteFill}
      />
      <WhiteEdgeWash radius={radius} />
      <View
        style={{
          position: "absolute",
          left: compact ? 10 : 13,
          right: compact ? 9 : 13,
          bottom: compact ? 9 : 12,
        }}
      >
        <View
          style={{
            ...imageTextBubbleCompact,
            alignSelf: "flex-start",
            maxWidth: "100%",
          }}
        >
          {!compact ? (
            <Text
              numberOfLines={1}
              style={{
                color: imageTitleMuted,
                fontSize: 8.5,
                fontWeight: "800",
                letterSpacing: 1.2,
              }}
            >
              {kicker}
            </Text>
          ) : null}
          <Text
            numberOfLines={1}
            style={{
              color: imageTitleInk,
              fontSize: compact ? 10.5 : 14,
              lineHeight: compact ? 13 : 18,
              fontWeight: "900",
              fontFamily: displayFont,
              marginTop: compact ? 0 : 2,
            }}
          >
            {title}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function CampaignBannerTile({
  image,
  title,
  subtitle,
  onPress,
  style,
}: {
  image: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}，${subtitle}`}
      testID="home-flower-promo-banner"
      onPress={onPress}
      style={({ pressed }) => [
        {
          ...imageCardEdge(16),
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.86)",
          opacity: pressed ? 0.84 : 1,
        },
        style,
      ]}
    >
      <Image
        source={image}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="right"
        transition={160}
      />
      <LinearGradient
        colors={[
          "rgba(255,255,255,0.99)",
          "rgba(255,255,255,0.95)",
          "rgba(255,255,255,0.66)",
          "rgba(255,255,255,0)",
        ]}
        locations={[0, 0.38, 0.66, 0.86]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <WhiteEdgeWash radius={16} />
      <View
        style={{
          position: "absolute",
          left: 10,
          right: "35%",
          top: 0,
          bottom: 0,
          justifyContent: "center",
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            color: "#0C0C0C",
            fontSize: 13,
            lineHeight: 16,
            fontWeight: "900",
            fontFamily: displayFont,
            letterSpacing: -0.15,
          }}
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            color: "rgba(0,0,0,0.66)",
            fontSize: 8.5,
            lineHeight: 11,
            fontWeight: "700",
            marginTop: 2,
          }}
        >
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

type DiscoverCard = {
  id: string;
  image: string;
  kicker: string;
  title: string;
  meta?: string;
  onPress: () => void;
};

function DiscoverMosaic({
  indexLabel,
  actionLabel,
  onAction,
  cards,
  grouped = false,
}: {
  indexLabel: string;
  actionLabel: string;
  onAction: () => void;
  cards: DiscoverCard[];
  grouped?: boolean;
}) {
  const lead = cards[0];
  if (!lead) return null;
  const side = cards[1] ?? lead;
  const smallCards = [cards[2] ?? lead, cards[3] ?? side];
  const cardGrid = (
    <View style={{ flex: 1, flexDirection: "row", gap: GRID_GAP }}>
      <ArtworkTile
        image={lead.image}
        kicker={lead.kicker}
        title={lead.title}
        meta={lead.meta}
        onPress={lead.onPress}
        style={{ flex: 1.06, height: "100%", minWidth: 0 }}
      />
      <View style={{ flex: 0.94, gap: GRID_GAP, minWidth: 0 }}>
        <ArtworkTile
          image={side.image}
          kicker={side.kicker}
          title={side.title}
          meta={side.meta}
          onPress={side.onPress}
          compact
          style={{ flex: 1, minHeight: 0 }}
        />
        <View
          style={{
            flex: 1,
            minHeight: 0,
            flexDirection: "row",
            gap: GRID_GAP,
          }}
        >
          {smallCards.map((card) => (
            <ArtworkTile
              key={card.id}
              image={card.image}
              kicker={card.kicker}
              title={card.title}
              onPress={card.onPress}
              compact
              style={{ flex: 1, minWidth: 0 }}
            />
          ))}
        </View>
      </View>
    </View>
  );

  return (
    <View style={{ height: grouped ? 268 : 248 }}>
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          borderTopWidth: 1,
          borderStyle: "dashed",
          borderColor: "rgba(255,255,255,0.72)",
        }}
      />
      <Text
        style={{
          position: "absolute",
          left: 8,
          top: 9,
          color: "rgba(61,104,120,0.52)",
          fontSize: 8,
          fontWeight: "800",
          letterSpacing: 1.5,
        }}
      >
        DISCOVER / {indexLabel}
      </Text>
      <Pressable
        onPress={onAction}
        hitSlop={8}
        style={{ position: "absolute", right: 8, top: 7 }}
      >
        <Text
          style={{
            color: "rgba(61,104,120,0.56)",
            fontSize: 9,
            fontWeight: "800",
          }}
        >
          {actionLabel}
        </Text>
      </Pressable>

      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 36,
          bottom: 0,
        }}
      >
        {grouped ? (
          <GalleryGroup style={{ flex: 1 }}>{cardGrid}</GalleryGroup>
        ) : (
          cardGrid
        )}
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const t = useTokens();
  const router = useRouter();
  const communityPosts = useCommunity((state) => state.posts);
  const communityUsers = useCommunity((state) => state.users);
  const { data: home } = useQuery({
    queryKey: ["home"],
    queryFn: api.getHomeFeed,
  });
  const { data: watermarkTemplates = [] } = useQuery({
    queryKey: ["wmTemplates"],
    queryFn: api.getWatermarkTemplates,
  });

  const featured = home?.featuredPools ?? [];
  const creators = home?.freshCreators ?? [];
  const categories = home?.categories ?? [];
  const hero = featured[0];
  const flowerPromo =
    featured.find((pool) => pool.id === "pool-mint-candy") ??
    featured.find((pool) => pool.title === "花影软糖机") ??
    featured[1] ??
    hero;
  const stripPools = [
    flowerPromo,
    featured[2] ?? featured[1] ?? hero,
    featured[3] ?? featured[2] ?? hero,
  ];
  const lowerPool = featured[4] ?? featured[1] ?? hero;
  const eventCover =
    featured[5]?.coverUrl ??
    featured[1]?.coverUrl ??
    hero?.coverUrl ??
    gachaDetailImages.related[0];
  const creatorSlides: CreatorCarouselItem[] = creators.length
    ? creators.slice(0, 3).map((creator, index) => ({
        key: creator.id,
        creatorId: creator.id,
        image:
          featured.find((pool) => pool.creatorId === creator.id)?.coverUrl ??
          creator.avatarUrl ??
          eventCover ??
          gachaDetailImages.related[index % gachaDetailImages.related.length],
        title: creator.displayName,
        meta: creator.shopName,
      }))
    : [
        {
          key: "creator-placeholder",
          image: eventCover,
          title: "新锐画师",
        },
      ];

  const communityPicks = communityPosts
    .filter((post) => !post.repostOf && post.images[0])
    .slice(0, 4);
  const communityCards: DiscoverCard[] = Array.from(
    { length: 4 },
    (_, index) => {
      const post = communityPicks[index];
      const author = post ? communityUsers[post.userId] : undefined;
      return {
        id: post?.id ?? `community-${index}`,
        image:
          post?.images[0] ??
          gachaDetailImages.related[index % gachaDetailImages.related.length],
        kicker: author?.name ?? "社区动态",
        title: post?.text ?? "看看大家正在分享什么",
        meta: post
          ? `${post.likes.toLocaleString()} 喜欢 · ${post.commentN} 评论`
          : undefined,
        onPress: () =>
          post
            ? router.push(`/post/${post.id}` as Href)
            : router.push("/community" as Href),
      };
    },
  );
  const watermarkCards: DiscoverCard[] = Array.from(
    { length: 4 },
    (_, index) => {
      const template = watermarkTemplates[index];
      return {
        id: template?.id ?? `watermark-${index}`,
        image:
          template?.previewUrl ??
          gachaDetailImages.stickers[index % gachaDetailImages.stickers.length],
        kicker:
          template?.kind === "logo"
            ? "LOGO 水印"
            : template
              ? "文字水印"
              : "水印模板",
        title: template?.name ?? "水印坊精选",
        meta: template
          ? template.free
            ? "免费使用"
            : `¥${template.priceCny}`
          : undefined,
        onPress: () =>
          template
            ? router.push({
                pathname: "/watermark/editor",
                params: template.flowId ? { flowId: template.flowId } : {},
              } as unknown as Href)
            : router.push("/watermark" as Href),
      };
    },
  );

  const goPool = (id?: string) =>
    id ? router.push(`/pool/${id}` as Href) : router.push("/mall" as Href);

  return (
    <Screen scene="tide" horizontalPadding={22}>
      <View style={{ width: "100%", gap: GRID_GAP }}>
        {/* 参考图顶部：工具图标悬在右上，品牌和长搜索框同排。 */}
        <View style={{ height: 56 }}>
          <View
            style={{
              position: "absolute",
              top: -3,
              right: 4,
              flexDirection: "row",
              alignItems: "center",
              gap: 18,
            }}
          >
            <Pressable
              hitSlop={10}
              onPress={() => router.push("/notifications" as Href)}
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
            >
              <Bell color="rgba(77,145,168,0.52)" size={20} strokeWidth={2.2} />
            </Pressable>
            <Pressable
              hitSlop={10}
              onPress={() => router.push("/membership" as Href)}
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
            >
              <Lightbulb
                color="rgba(77,145,168,0.52)"
                size={22}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>

          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: GRID_GAP,
            }}
          >
            <Text
              style={{
                width: 76,
                color: "#86C8DC",
                fontSize: 24,
                fontWeight: "700",
                fontFamily: displayFont,
                letterSpacing: 0.4,
              }}
            >
              光与水
            </Text>
            <Pressable
              onPress={() => router.push("/search" as Href)}
              style={({ pressed }) => ({
                flex: 1,
                height: 44,
                borderRadius: 24,
                backgroundColor: "rgba(255,255,255,0.62)",
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 16,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <Search color={t.fgMuted} size={18} strokeWidth={1.9} />
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  color: "rgba(65,103,118,0.48)",
                  fontSize: 11,
                  fontWeight: "700",
                  marginLeft: 9,
                }}
              >
                搜索作品、画师、系列
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 主视觉：分隔信息在上，两个圆形缩略图压住横幅上沿。 */}
        <View style={{ height: 174 }}>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              borderTopWidth: 1,
              borderStyle: "dashed",
              borderColor: "rgba(255,255,255,0.72)",
            }}
          />
          <Text
            style={{
              position: "absolute",
              left: 8,
              top: 9,
              color: "rgba(61,104,120,0.52)",
              fontSize: 8,
              fontWeight: "800",
              letterSpacing: 1.5,
            }}
          >
            CURATED / 01
          </Text>
          <Pressable
            onPress={() => router.push("/mall" as Href)}
            hitSlop={8}
            style={{ position: "absolute", right: 8, top: 7 }}
          >
            <Text
              style={{
                color: "rgba(61,104,120,0.56)",
                fontSize: 9,
                fontWeight: "800",
              }}
            >
              全部作品
            </Text>
          </Pressable>

          <Pressable
            onPress={() => goPool(hero?.id)}
            style={({ pressed }) => ({
              ...imageCardEdge(20),
              position: "absolute",
              left: 0,
              right: 0,
              top: 40,
              height: 134,
              overflow: "hidden",
              backgroundColor: "rgba(255,255,255,0.2)",
              opacity: pressed ? 0.86 : 1,
            })}
          >
            <Image
              source={hero?.coverUrl ?? gachaDetailImages.related[1]}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={200}
            />
            <LinearGradient
              colors={imageTitleWashColors}
              locations={[0.58, 0.82, 1]}
              style={StyleSheet.absoluteFill}
            />
            <WhiteEdgeWash radius={20} />
            <View
              style={{
                position: "absolute",
                left: 14,
                right: 14,
                bottom: 12,
              }}
            >
              <View
                style={{
                  ...imageTextBubble,
                  alignSelf: "flex-start",
                  maxWidth: "100%",
                }}
              >
                <Text
                  style={{
                    color: imageTitleMuted,
                    fontSize: 8,
                    fontWeight: "800",
                    letterSpacing: 1.6,
                  }}
                >
                  FEATURED COLLECTION
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: imageTitleInk,
                    fontSize: 19,
                    fontWeight: "900",
                    fontFamily: displayFont,
                    marginTop: 2,
                  }}
                >
                  {hero?.title ?? "潮光之盒"}
                </Text>
              </View>
            </View>
          </Pressable>

          {featured.length > 1 ? (
            <View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 17,
                zIndex: 4,
                alignItems: "center",
              }}
            >
              <View style={{ flexDirection: "row", gap: 30 }}>
                {featured.slice(1, 3).map((pool) => (
                  <Pressable
                    key={pool.id}
                    onPress={() => goPool(pool.id)}
                    style={({ pressed }) => ({
                      width: 52,
                      height: 52,
                      borderRadius: 26,
                      padding: 3,
                      backgroundColor: "rgba(255,255,255,0.72)",
                      opacity: pressed ? 0.72 : 1,
                    })}
                  >
                    <Image
                      source={pool.coverUrl}
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: 23,
                      }}
                      contentFit="cover"
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </View>

        {/* 第二层：一张横向主卡加两张窄卡。 */}
        <View style={{ height: 64, flexDirection: "row", gap: GRID_GAP }}>
          {stripPools.map((pool, index) =>
            index === 0 ? (
              <CampaignBannerTile
                key={`${pool?.id ?? "strip"}-${index}`}
                image={pool?.coverUrl ?? gachaDetailImages.related[0]}
                title={`${pool?.title ?? "花影软糖机"} 企划开启！`}
                subtitle={`${pool?.shopName ?? "薄荷小径"}上新中 · 点击前往 ›`}
                onPress={() => goPool(pool?.id)}
                style={{ flex: 2.8, height: "100%" }}
              />
            ) : (
              <ArtworkTile
                key={`${pool?.id ?? "strip"}-${index}`}
                image={
                  pool?.coverUrl ??
                  gachaDetailImages.related[
                    index % gachaDetailImages.related.length
                  ]
                }
                kicker={categories[index]?.label ?? "NEW"}
                title={pool?.title ?? "光与水精选"}
                onPress={() => goPool(pool?.id)}
                compact
                style={{
                  flex: index === 1 ? 0.82 : 0.66,
                  height: "100%",
                }}
              />
            ),
          )}
        </View>

        {/* 第三层：左侧竖向大图，右侧两张等高横图。 */}
        <GalleryGroup style={{ height: 194 }}>
          <View style={{ flex: 1, flexDirection: "row", gap: GRID_GAP }}>
            <ArtworkTile
              image={eventCover}
              kicker="本期企划"
              title={currentEvent.title}
              meta={currentEvent.period}
              onPress={() => router.push(`/event/${currentEvent.id}` as Href)}
              style={{ flex: 38, height: "100%", minWidth: 0 }}
            />
            <View style={{ flex: 62, gap: GRID_GAP, minWidth: 0 }}>
              <ArtworkTile
                image={lowerPool?.coverUrl ?? gachaDetailImages.related[2]}
                kicker="热门扭蛋池"
                title={lowerPool?.title ?? "编辑精选"}
                meta={
                  lowerPool
                    ? `${lowerPool.unitPrice.amount} 钻 / 抽`
                    : undefined
                }
                onPress={() => goPool(lowerPool?.id)}
                compact
                style={{ flex: 1 }}
              />
              <CreatorCarouselTile
                items={creatorSlides}
                onPress={(item) =>
                  item.creatorId
                    ? router.push(`/shop/${item.creatorId}` as Href)
                    : router.push("/mall" as Href)
                }
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </GalleryGroup>

        <DiscoverMosaic
          indexLabel="02"
          actionLabel="更多动态"
          onAction={() => router.push("/community" as Href)}
          cards={communityCards}
        />
        <DiscoverMosaic
          indexLabel="03"
          actionLabel="更多水印"
          onAction={() => router.push("/watermark" as Href)}
          cards={watermarkCards}
          grouped
        />
      </View>
    </Screen>
  );
}
