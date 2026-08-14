import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, Lightbulb, Search } from "lucide-react-native";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { currentEvent } from "@/lib/events";
import { gachaDetailImages } from "@/lib/gacha-assets";
import { useCommunity } from "@/store/community";
import { useTokens } from "@/theme/tokens";

const GRID_GAP = 10;

const overlayText = {
  textShadowColor: "rgba(8,23,31,0.42)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 7,
} as const;

function ArtworkTile({
  image,
  kicker,
  title,
  meta,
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
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          borderRadius: compact ? 22 : 26,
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
        colors={["rgba(8,23,31,0.02)", "rgba(8,23,31,0.78)"]}
        locations={[0.32, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={{
          position: "absolute",
          left: compact ? 10 : 13,
          right: compact ? 9 : 13,
          bottom: compact ? 9 : 12,
        }}
      >
        <Text
          numberOfLines={1}
          style={[
            {
              color: "rgba(255,255,255,0.7)",
              fontSize: compact ? 7.5 : 8.5,
              fontWeight: "800",
              letterSpacing: compact ? 0.8 : 1.2,
            },
            overlayText,
          ]}
        >
          {kicker}
        </Text>
        <Text
          numberOfLines={compact ? 1 : 2}
          style={[
            {
              color: "#fff",
              fontSize: compact ? 10.5 : 14,
              lineHeight: compact ? 13 : 18,
              fontWeight: "900",
              marginTop: 2,
            },
            overlayText,
          ]}
        >
          {title}
        </Text>
        {meta ? (
          <Text
            numberOfLines={1}
            style={[
              {
                color: "rgba(255,255,255,0.7)",
                fontSize: 8.5,
                fontWeight: "700",
                marginTop: 3,
              },
              overlayText,
            ]}
          >
            {meta}
          </Text>
        ) : null}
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
}: {
  indexLabel: string;
  actionLabel: string;
  onAction: () => void;
  cards: DiscoverCard[];
}) {
  const lead = cards[0];
  if (!lead) return null;
  const side = cards[1] ?? lead;
  const smallCards = [cards[2] ?? lead, cards[3] ?? side];

  return (
    <View style={{ height: 248 }}>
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
          flexDirection: "row",
          gap: GRID_GAP,
        }}
      >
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
  const stripPools = [
    featured[1] ?? hero,
    featured[2] ?? featured[1] ?? hero,
    featured[3] ?? featured[2] ?? hero,
  ];
  const lowerPool = featured[4] ?? featured[1] ?? hero;
  const freshCreator = creators[0];
  const eventCover =
    featured[5]?.coverUrl ??
    featured[1]?.coverUrl ??
    hero?.coverUrl ??
    gachaDetailImages.related[0];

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
    <Screen scene="tide" horizontalPadding={18}>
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
                fontWeight: "900",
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
              position: "absolute",
              left: 0,
              right: 0,
              top: 40,
              height: 134,
              borderRadius: 27,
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
              colors={[
                "rgba(8,23,31,0.01)",
                "rgba(8,23,31,0.12)",
                "rgba(8,23,31,0.72)",
              ]}
              locations={[0, 0.5, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={{
                position: "absolute",
                left: 14,
                right: 14,
                bottom: 12,
              }}
            >
              <Text
                style={[
                  {
                    color: "rgba(255,255,255,0.68)",
                    fontSize: 8,
                    fontWeight: "800",
                    letterSpacing: 1.6,
                  },
                  overlayText,
                ]}
              >
                FEATURED COLLECTION
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  {
                    color: "#fff",
                    fontSize: 19,
                    fontWeight: "900",
                    marginTop: 2,
                  },
                  overlayText,
                ]}
              >
                {hero?.title ?? "潮光之盒"}
              </Text>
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
        <View style={{ height: 58, flexDirection: "row", gap: GRID_GAP }}>
          {stripPools.map((pool, index) => (
            <ArtworkTile
              key={`${pool?.id ?? "strip"}-${index}`}
              image={
                pool?.coverUrl ??
                gachaDetailImages.related[
                  index % gachaDetailImages.related.length
                ]
              }
              kicker={
                categories[index]?.label ?? (index === 0 ? "精选" : "NEW")
              }
              title={pool?.title ?? "光与水精选"}
              onPress={() => goPool(pool?.id)}
              compact
              style={{
                flex: index === 0 ? 2.8 : index === 1 ? 0.82 : 0.66,
                height: "100%",
              }}
            />
          ))}
        </View>

        {/* 第三层：左侧竖向大图，右侧两张等高横图。 */}
        <View
          style={{
            height: 174,
            flexDirection: "row",
            gap: GRID_GAP,
          }}
        >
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
                lowerPool ? `${lowerPool.unitPrice.amount} 钻 / 抽` : undefined
              }
              onPress={() => goPool(lowerPool?.id)}
              compact
              style={{ flex: 1 }}
            />
            <ArtworkTile
              image={
                gachaDetailImages.related[3] ??
                freshCreator?.avatarUrl ??
                eventCover
              }
              kicker="画师上新"
              title={freshCreator?.displayName ?? "新锐画师"}
              meta={freshCreator?.shopName}
              onPress={() =>
                freshCreator
                  ? router.push(`/shop/${freshCreator.id}` as Href)
                  : router.push("/mall" as Href)
              }
              compact
              style={{ flex: 1 }}
            />
          </View>
        </View>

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
        />
      </View>
    </Screen>
  );
}
