import { useRef, useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { useTokens } from "@/theme/tokens";

export type GalleryItem = { thumbUrl: string; name: string; tag?: string; tagBg?: string };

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
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ marginHorizontal: 18, borderRadius: 20, overflow: "hidden", backgroundColor: t.surfaceMuted }}>
        <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16}>
          {items.map((it, i) => (
            <View key={i} style={{ width: w, height: w * 1.16 }}>
              {w > 0 ? <Image source={{ uri: it.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} /> : null}
            </View>
          ))}
        </ScrollView>
        {cur?.tag ? (
          <View style={{ position: "absolute", left: 0, top: 16, backgroundColor: cur.tagBg ?? t.violet, paddingHorizontal: 12, paddingVertical: 5, borderTopRightRadius: 12, borderBottomRightRadius: 12 }}>
            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>{cur.tag}</Text>
          </View>
        ) : null}
        <View style={{ position: "absolute", right: 12, bottom: 12, backgroundColor: "rgba(22,36,63,0.6)", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 }}>
          <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>
            {idx + 1}/{items.length}
          </Text>
        </View>
      </View>

      {/* 圆点 */}
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 10 }}>
        {items.map((_, i) => (
          <View key={i} style={{ width: i === idx ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === idx ? t.aqua : t.border }} />
        ))}
      </View>

      {/* 套系缩略条 */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 18, paddingTop: 12 }}>
        {items.map((it, i) => (
          <Pressable key={i} onPress={() => go(i)} style={{ alignItems: "center", gap: 4, width: 64 }}>
            <View style={{ width: 64, height: 80, borderRadius: 12, overflow: "hidden", borderWidth: i === idx ? 2 : 1, borderColor: i === idx ? t.aqua : t.border }}>
              <Image source={{ uri: it.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={120} />
            </View>
            <Text style={{ fontSize: 10, fontWeight: "700", color: i === idx ? t.aqua : t.fgMuted }} numberOfLines={1}>
              {it.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
