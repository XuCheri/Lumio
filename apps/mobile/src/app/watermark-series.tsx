import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

const img = (s: string) => `https://picsum.photos/seed/lumio-wm-${s}/240/360`;

type Series = {
  id: string;
  name: string;
  price: number;
  h: number;
  a: string;
  b: string;
};
const SERIES: Series[] = [
  {
    id: "tide-wukong",
    name: "潮汐物语·悟空杨戬",
    price: 12,
    h: 208,
    a: "wk1",
    b: "wk2",
  },
  { id: "starsea", name: "星海誓约", price: 18, h: 176, a: "ss1", b: "ss2" },
  {
    id: "candy-twins",
    name: "软糖恋人·双子",
    price: 12,
    h: 176,
    a: "ct1",
    b: "ct2",
  },
  { id: "moonsea", name: "月海信笺", price: 15, h: 208, a: "ms1", b: "ms2" },
  { id: "butterfly", name: "蝶梦星砂", price: 20, h: 196, a: "bf1", b: "bf2" },
  { id: "mint", name: "薄荷气泡夏", price: 12, h: 172, a: "mt1", b: "mt2" },
];

function SeriesCard({ s, onPress }: { s: Series; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          overflow: "hidden",
          backgroundColor: "transparent",
          opacity: pressed ? 0.88 : 1,
        },
        softCardEdge(21),
      ]}
    >
      <View style={{ height: s.h, flexDirection: "row" }}>
        <View style={{ flex: 1, height: s.h }}>
          <Image
            source={{ uri: img(s.a) }}
            style={{ width: "100%", height: s.h }}
            contentFit="cover"
            transition={160}
          />
          <Text
            style={{
              position: "absolute",
              bottom: 6,
              left: 6,
              fontSize: 8,
              fontWeight: "800",
              color: "rgba(255,255,255,0.75)",
              letterSpacing: 1,
            }}
          >
            LUMIO ✦
          </Text>
        </View>
        <View
          style={{
            flex: 1,
            height: s.h,
            borderLeftWidth: 1,
            borderLeftColor: "rgba(255,255,255,0.38)",
          }}
        >
          <Image
            source={{ uri: img(s.b) }}
            style={{ width: "100%", height: s.h }}
            contentFit="cover"
            transition={160}
          />
          <Text
            style={{
              position: "absolute",
              bottom: 6,
              right: 6,
              fontSize: 8,
              fontWeight: "800",
              color: "rgba(255,255,255,0.75)",
              letterSpacing: 1,
            }}
          >
            LUMIO ✦
          </Text>
        </View>
        <LinearGradient
          colors={["transparent", "rgba(8,20,27,0.12)", "rgba(8,20,27,0.78)"]}
          locations={[0, 0.52, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: Math.min(104, s.h * 0.52),
          }}
        />
        <WhiteEdgeWash radius={21} />
        <View
          style={{
            position: "absolute",
            left: 14,
            right: 14,
            bottom: 13,
            gap: 3,
          }}
        >
          <Text
            numberOfLines={2}
            style={{
              fontWeight: "900",
              fontSize: 14.5,
              fontFamily: displayFont,
              color: "#fff",
              lineHeight: 19,
              textShadowColor: "rgba(0,0,0,0.32)",
              textShadowRadius: 5,
            }}
          >
            {s.name}
          </Text>
          <Text
            style={{
              fontSize: 10.5,
              color: "rgba(255,255,255,0.8)",
              fontWeight: "800",
              letterSpacing: 0.8,
            }}
          >
            套组 · {s.price} 钻
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function WatermarkSeriesScreen() {
  const t = useTokens();
  const router = useRouter();
  const [toast, setToast] = useState("");

  const left = SERIES.filter((_, i) => i % 2 === 0);
  const right = SERIES.filter((_, i) => i % 2 === 1);
  const pick = (s: Series) => {
    setToast(`已选择「${s.name}」，购买/出图功能开发中`);
    setTimeout(() => setToast(""), 2200);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          {/* nav */}
          <View
            style={{
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Pressable
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/mall")
              }
              hitSlop={8}
              style={{
                position: "absolute",
                left: 22,
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 18,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              选择水印系列
            </Text>
          </View>

          {/* info */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              marginHorizontal: 22,
              marginTop: 6,
              paddingBottom: 13,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(255,255,255,0.58)",
              borderStyle: "dashed",
            }}
          >
            <Text style={{ fontSize: 18 }}>💧</Text>
            <Text
              style={{
                fontSize: 12.5,
                color: t.fgMuted,
                fontWeight: "700",
                lineHeight: 18,
                flex: 1,
              }}
            >
              为你抽到的头像挑选官方配套水印，一键秒出
            </Text>
          </View>

          {/* masonry */}
          <View
            style={{
              flexDirection: "row",
              paddingHorizontal: 22,
              paddingTop: 14,
              gap: 12,
            }}
          >
            {[left, right].map((col, ci) => (
              <View
                key={ci}
                style={{ flex: 1, gap: 12, paddingTop: ci === 1 ? 24 : 0 }}
              >
                {col.map((s) => (
                  <SeriesCard key={s.id} s={s} onPress={() => pick(s)} />
                ))}
              </View>
            ))}
          </View>
        </SafeAreaView>
      </ScrollView>

      {toast ? (
        <View
          style={{
            position: "absolute",
            bottom: 60,
            left: 0,
            right: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              backgroundColor: "rgba(22,36,63,0.92)",
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 12,
              maxWidth: "86%",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
              {toast}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
