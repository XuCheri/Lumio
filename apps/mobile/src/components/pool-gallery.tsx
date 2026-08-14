import { useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import { WhiteEdgeWash } from "@/components/ui";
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

export type GalleryItem = {
  thumbUrl: string;
  name: string;
  tag?: string;
  tagBg?: string;
};

/** 扭蛋详情主图轮播 + 套系缩略条（替代扭蛋机 hero）。 */
export function PoolGallery({ items }: { items: GalleryItem[] }) {
  const t = useTokens();
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(0);
  const ref = useRef<ScrollView>(null);

  const go = (i: number) => {
    setIdx(i);
    if (w > 0) ref.current?.scrollTo({ x: i * w, animated: true });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (w > 0) setIdx(Math.round(e.nativeEvent.contentOffset.x / w));
  };

  if (items.length === 0) return null;
  const cur = items[Math.min(idx, items.length - 1)];

  return (
    <View>
      {/* 主图轮播 */}
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[
          {
            marginHorizontal: 22,
            borderRadius: 23,
            overflow: "hidden",
            backgroundColor: t.surfaceMuted,
          },
          imageCardEdge(23),
        ]}
      >
        <ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
        >
          {items.map((it, i) => (
            <View key={i} style={{ width: w, height: w * 0.82 }}>
              {w > 0 ? (
                <Image
                  source={it.thumbUrl}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                  transition={160}
                />
              ) : null}
            </View>
          ))}
        </ScrollView>
        <LinearGradient
          colors={imageTitleWashColors}
          locations={[0, 0.64, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "44%",
          }}
          pointerEvents="none"
        />
        <WhiteEdgeWash radius={23} />
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 18,
            right: 60,
            bottom: 16,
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
                color: imageTitleInk,
                fontSize: 20,
                fontWeight: "900",
                fontFamily: displayFont,
              }}
              numberOfLines={1}
            >
              {cur?.name}
            </Text>
            {cur?.tag ? (
              <Text
                style={{
                  color: imageTitleMuted,
                  fontSize: 11,
                  fontWeight: "700",
                  marginTop: 2,
                }}
              >
                {cur.tag}
              </Text>
            ) : null}
          </View>
        </View>
        <Text
          style={{
            position: "absolute",
            right: 14,
            bottom: 14,
            color: imageTitleMuted,
            fontSize: 11,
            fontWeight: "800",
            ...imageTextBubbleCompact,
          }}
        >
          {idx + 1}/{items.length}
        </Text>
      </View>

      {/* 圆形套系缩略图独立成行，完整露出触控区域，避免与主图互相裁切。 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ height: 72, marginTop: 10, overflow: "visible" }}
        contentContainerStyle={{
          gap: 12,
          paddingHorizontal: 22,
          paddingTop: 4,
          paddingBottom: 10,
          alignItems: "center",
        }}
      >
        {items.map((it, i) => (
          <Pressable
            key={i}
            onPress={() => go(i)}
            style={{ alignItems: "center", width: 58 }}
          >
            <View
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                overflow: "hidden",
                borderWidth: i === idx ? 2 : 1,
                borderColor: "rgba(0,0,0,0.72)",
                backgroundColor: t.glassBg,
                opacity: i === idx ? 1 : 0.78,
              }}
            >
              <Image
                source={it.thumbUrl}
                style={{ width: "100%", height: "100%", borderRadius: 29 }}
                contentFit="cover"
                transition={120}
              />
              <WhiteEdgeWash radius={29} strength={0.38} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
