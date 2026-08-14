import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { WhiteEdgeWash } from "@/components/ui";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTextOnLightInk,
  imageTextOnLightMuted,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  useTokens,
} from "@/theme/tokens";
import { currencyLabel, poolTierLabel, type GachaPool } from "@lumio/shared";

/** 扭蛋池卡片（首页热门 / 商家 / 会场共用）：整张插画就是入口，信息直接叠图。 */
export function PoolCard({ pool }: { pool: GachaPool }) {
  const t = useTokens();
  const router = useRouter();
  const progress =
    pool.collectionTotal > 0 ? pool.collectedCount / pool.collectionTotal : 0;
  const free = pool.unitPrice.amount === 0;
  return (
    <Pressable
      onPress={() => router.push(`/pool/${pool.id}` as Href)}
      className="active:opacity-90"
      style={[
        {
          height: 238,
          borderRadius: 23,
          overflow: "hidden",
          backgroundColor: t.surfaceMuted,
        },
        imageCardEdge(23),
      ]}
    >
      <Image
        source={pool.coverUrl}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={180}
      />
      <LinearGradient
        colors={imageTitleWashColors}
        locations={[0.58, 0.82, 1]}
        style={{ position: "absolute", inset: 0 }}
      />
      <WhiteEdgeWash radius={23} />

      <View
        style={{
          position: "absolute",
          top: 14,
          left: 14,
          flexDirection: "row",
          gap: 8,
        }}
      >
        <Text
          style={{
            color: imageTextOnLightInk,
            fontSize: 10.5,
            fontWeight: "800",
            backgroundColor: "rgba(255,255,255,0.62)",
            paddingHorizontal: 9,
            paddingVertical: 4,
            borderRadius: 10,
          }}
        >
          {poolTierLabel[pool.tier]}
        </Text>
        {pool.endsAt ? (
          <Text
            style={{
              color: imageTextOnLightMuted,
              fontSize: 10.5,
              fontWeight: "700",
              paddingTop: 4,
            }}
          >
            即将结束
          </Text>
        ) : null}
      </View>
      {pool.boundOnly ? (
        <Text
          style={{
            position: "absolute",
            right: 15,
            top: 18,
            color: imageTextOnLightInk,
            fontSize: 10.5,
            fontWeight: "800",
          }}
        >
          绑定专属
        </Text>
      ) : null}

      <View
        style={{
          position: "absolute",
          left: 16,
          right: 16,
          bottom: 15,
          gap: 5,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <View style={{ ...imageTextBubble, maxWidth: "68%" }}>
            <Text
              style={{
                color: imageTitleInk,
                fontSize: 19,
                fontWeight: "900",
                fontFamily: displayFont,
              }}
              numberOfLines={1}
            >
              {pool.title}
            </Text>
            <Text
              style={{
                color: imageTitleMuted,
                fontSize: 11.5,
                fontWeight: "700",
                marginTop: 2,
              }}
            >
              {pool.shopName} · 概率公开
            </Text>
          </View>
          <View
            style={{
              ...imageTextBubbleCompact,
              alignItems: "flex-end",
              gap: 2,
              maxWidth: "38%",
            }}
          >
            <Text
              style={{ color: imageTitleInk, fontSize: 13, fontWeight: "900" }}
            >
              {free
                ? "免费"
                : `${pool.unitPrice.amount} ${currencyLabel[pool.unitPrice.currency]}/抽`}
            </Text>
            <Text
              style={{
                color: imageTitleMuted,
                fontSize: 9.5,
                fontWeight: "700",
              }}
            >
              已收集 {pool.collectedCount}/{pool.collectionTotal}
            </Text>
          </View>
        </View>
        <View
          style={{
            height: 2,
            borderRadius: 2,
            backgroundColor: "rgba(46,82,96,0.18)",
            overflow: "hidden",
          }}
        >
          <View
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: "100%",
              backgroundColor: imageTextOnLightInk,
            }}
          />
        </View>
      </View>
    </Pressable>
  );
}
