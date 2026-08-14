import { useEffect, useRef, useState } from "react";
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
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  useTokens,
} from "@/theme/tokens";

export type Poster = {
  id: string;
  title: string;
  subtitle?: string;
  tag?: string;
  cover: string;
  onPress?: () => void;
};

/** 首页扭蛋海报轮播：整宽大图 + 底部信息条 + 可点圆点指示，4s 自动轮播（用户交互时暂停）。 */
export function PosterCarousel({
  posters,
  ratio = 0.42,
}: {
  posters: Poster[];
  ratio?: number;
}) {
  const t = useTokens();
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(0);
  const idxRef = useRef(0);
  const draggingRef = useRef(false);
  const lastTouchRef = useRef(0);
  const scrollRef = useRef<ScrollView>(null);
  const h = Math.round(w * ratio);

  const goTo = (i: number, byUser = false) => {
    if (!w) return;
    scrollRef.current?.scrollTo({ x: i * w, animated: true });
    idxRef.current = i;
    setIdx(i);
    if (byUser) lastTouchRef.current = Date.now();
  };

  // 自动轮播：拖动中或刚交互过（3.5s 冷却）则跳过本次翻页
  useEffect(() => {
    if (!w || posters.length < 2) return;
    const timer = setInterval(() => {
      if (draggingRef.current || Date.now() - lastTouchRef.current < 3500)
        return;
      goTo((idxRef.current + 1) % posters.length);
    }, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, posters.length]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!w) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / w);
    if (i !== idxRef.current && i >= 0 && i < posters.length) {
      idxRef.current = i;
      setIdx(i);
    }
  };

  const touchStart = () => {
    draggingRef.current = true;
    lastTouchRef.current = Date.now();
  };
  const touchEnd = () => {
    draggingRef.current = false;
    lastTouchRef.current = Date.now();
  };

  return (
    <View
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
      // aspectRatio 保证测宽前后高度一致，不产生布局跳动
      style={{
        aspectRatio: 1 / ratio,
        marginTop: posters.length > 1 ? 22 : 0,
        overflow: "visible",
      }}
    >
      {w > 0 && posters.length > 0 ? (
        <>
          <View
            style={[
              {
                flex: 1,
                borderRadius: 23,
                overflow: "hidden",
                backgroundColor: t.surfaceMuted,
              },
              imageCardEdge(23),
            ]}
          >
            <ScrollView
              ref={scrollRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={onScroll}
              scrollEventThrottle={32}
              onTouchStart={touchStart}
              onTouchEnd={touchEnd}
              onScrollBeginDrag={touchStart}
              onScrollEndDrag={touchEnd}
              style={{ width: w, height: h }}
            >
              {posters.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={p.onPress}
                  style={{ width: w, height: h }}
                >
                  <Image
                    source={p.cover}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                    transition={200}
                  />
                  {/* 底部信息条 */}
                  <LinearGradient
                    colors={imageTitleWashColors}
                    locations={[0, 0.64, 1]}
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      minHeight: 88,
                    }}
                  />
                  <WhiteEdgeWash radius={23} />
                  {p.tag ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 14,
                        left: 14,
                        backgroundColor: "rgba(255,255,255,0.42)",
                        borderRadius: 12,
                        paddingHorizontal: 11,
                        paddingVertical: 5,
                      }}
                    >
                      <Text
                        style={{ fontSize: 11, fontWeight: "800", color: t.fg }}
                      >
                        {p.tag}
                      </Text>
                    </View>
                  ) : null}
                  <View
                    style={{
                      position: "absolute",
                      left: 16,
                      right: 78,
                      bottom: 13,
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
                        style={{
                          fontSize: 15.5,
                          fontWeight: "800",
                          fontFamily: displayFont,
                          color: imageTitleInk,
                        }}
                        numberOfLines={1}
                      >
                        {p.title}
                      </Text>
                      {p.subtitle ? (
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "700",
                            color: imageTitleMuted,
                            marginTop: 1,
                          }}
                          numberOfLines={1}
                        >
                          {p.subtitle}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          {/* 参考图中的悬浮头像：从相邻海报提取缩略图，形成轻量拼贴层次。 */}
          {posters.length > 1 ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: -26,
                left: "50%",
                marginLeft: -67,
                flexDirection: "row",
                gap: 22,
              }}
            >
              {posters.slice(0, 2).map((poster) => (
                <View
                  key={`orb-${poster.id}`}
                  style={[
                    {
                      width: 56,
                      height: 56,
                      borderRadius: 28,
                      padding: 3,
                      backgroundColor: t.glassBg,
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.72)",
                    },
                  ]}
                >
                  <View
                    style={{ flex: 1, borderRadius: 24, overflow: "hidden" }}
                  >
                    <Image
                      source={poster.cover}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                    <WhiteEdgeWash radius={24} strength={0.38} />
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          {/* 圆点指示器（可点切页，桌面浏览器也能翻页） */}
          <View
            style={{
              position: "absolute",
              right: 14,
              bottom: 14,
              flexDirection: "row",
              gap: 5,
            }}
          >
            {posters.map((p, i) => (
              <Pressable key={p.id} onPress={() => goTo(i, true)} hitSlop={6}>
                <View
                  style={{
                    width: i === idx ? 16 : 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor:
                      i === idx ? "#fff" : "rgba(255,255,255,0.55)",
                  }}
                />
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        // 加载骨架：海报数据未就绪
        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontSize: 12, fontWeight: "700", color: t.fgMuted }}>
            海报加载中…
          </Text>
        </View>
      )}
    </View>
  );
}
