import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, ChevronRight, Search } from "lucide-react-native";

import { shadow, useTokens } from "@/theme/tokens";

const img = (s: string) => `https://picsum.photos/seed/lumio-wm-${s}/240/360`;

type Series = { id: string; name: string; price: number; h: number; a: string; b: string };
const SERIES: Series[] = [
  { id: "tide-wukong", name: "潮汐物语·悟空杨戬", price: 12, h: 200, a: "wk1", b: "wk2" },
  { id: "starsea", name: "星海誓约", price: 18, h: 168, a: "ss1", b: "ss2" },
  { id: "candy-twins", name: "软糖恋人·双子", price: 12, h: 210, a: "ct1", b: "ct2" },
  { id: "moonsea", name: "月海信笺", price: 15, h: 176, a: "ms1", b: "ms2" },
  { id: "butterfly", name: "蝶梦星砂", price: 20, h: 196, a: "bf1", b: "bf2" },
  { id: "mint", name: "薄荷气泡夏", price: 12, h: 164, a: "mt1", b: "mt2" },
];

function SeriesCard({ s, onPress }: { s: Series; onPress: () => void }) {
  const t = useTokens();
  return (
    <Pressable onPress={onPress} style={[{ borderRadius: 22, overflow: "hidden", backgroundColor: t.surface }, shadow(t, "sm")]}>
      <View style={{ height: s.h, flexDirection: "row" }}>
        <View style={{ flex: 1, height: s.h }}>
          <Image source={{ uri: img(s.a) }} style={{ width: "100%", height: s.h }} contentFit="cover" transition={160} />
          <Text style={{ position: "absolute", bottom: 6, left: 6, fontSize: 8, fontWeight: "800", color: "rgba(255,255,255,0.75)", letterSpacing: 1 }}>LUMIO ✦</Text>
        </View>
        <View style={{ flex: 1, height: s.h, borderLeftWidth: 2, borderLeftColor: "#fff" }}>
          <Image source={{ uri: img(s.b) }} style={{ width: "100%", height: s.h }} contentFit="cover" transition={160} />
          <Text style={{ position: "absolute", bottom: 6, right: 6, fontSize: 8, fontWeight: "800", color: "rgba(255,255,255,0.75)", letterSpacing: 1 }}>LUMIO ✦</Text>
        </View>
        <View style={[{ position: "absolute", bottom: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}>
          <Search size={15} color={t.aqua} strokeWidth={2.4} />
        </View>
      </View>
      <View style={{ padding: 13, paddingTop: 11 }}>
        <Text style={{ fontWeight: "800", fontSize: 14.5, color: t.fg, lineHeight: 19 }}>{s.name}</Text>
        <View style={{ alignSelf: "flex-start", marginTop: 7, backgroundColor: t.fgMuted + "1F", paddingHorizontal: 9, paddingVertical: 2, borderRadius: 8 }}>
          <Text style={{ fontSize: 10, fontWeight: "800", color: t.fgMuted }}>套组</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
          <Text style={{ fontSize: 15, color: t.gold, fontWeight: "800" }}>{s.price}💎</Text>
          <ChevronRight size={18} color={t.fgMuted} strokeWidth={2.2} />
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
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          {/* nav */}
          <View style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/mall"))}
              hitSlop={8}
              style={[{ position: "absolute", left: 18, width: 38, height: 38, borderRadius: 19, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}
            >
              <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Text style={{ fontWeight: "800", fontSize: 18, color: t.fg }}>选择水印系列</Text>
          </View>

          {/* info */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 18, marginTop: 8, backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 13 }}>
            <Text style={{ fontSize: 18 }}>💧</Text>
            <Text style={{ fontSize: 12.5, color: t.fgMuted, fontWeight: "700", lineHeight: 18, flex: 1 }}>
              为你抽到的头像挑选官方配套水印，一键秒出
            </Text>
          </View>

          {/* masonry */}
          <View style={{ flexDirection: "row", paddingHorizontal: 14, paddingTop: 16, gap: 10 }}>
            {[left, right].map((col, ci) => (
              <View key={ci} style={{ flex: 1, gap: 10 }}>
                {col.map((s) => (
                  <SeriesCard key={s.id} s={s} onPress={() => pick(s)} />
                ))}
              </View>
            ))}
          </View>
        </SafeAreaView>
      </ScrollView>

      {toast ? (
        <View style={{ position: "absolute", bottom: 60, left: 0, right: 0, alignItems: "center" }}>
          <View style={{ backgroundColor: "rgba(22,36,63,0.92)", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 16, maxWidth: "86%" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{toast}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
