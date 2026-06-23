import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { GoldCapsule, MachineSvg } from "@/components/gacha-machine";
import { api } from "@/lib/api";
import { useGacha, type DrawKind } from "@/store/gacha";
import { useTokens } from "@/theme/tokens";
import { drawModeLabel, type GachaDrawResultItem, type GachaPool, type Rarity } from "@lumio/shared";

const NATIVE = Platform.OS !== "web";
const web = Platform.OS === "web";

function rarityBorder(r: Rarity) {
  return r === "hidden"
    ? { borderWidth: 2, borderColor: "#FFD98A" }
    : r === "rare"
      ? { borderWidth: 2, borderColor: "#A6BCF7" }
      : { borderWidth: 1.5, borderColor: "rgba(255,255,255,0.4)" };
}
function rarityGlow(r: Rarity): any {
  if (!web) return null;
  return r === "hidden"
    ? { boxShadow: "0 0 16px rgba(217,154,46,0.85)" }
    : r === "rare"
      ? { boxShadow: "0 0 12px rgba(110,140,230,0.65)" }
      : null;
}

function ShakingMachine() {
  const [v] = useState(() => new Animated.Value(0));
  const [d] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 500, easing: Easing.linear, useNativeDriver: NATIVE }));
    const b = Animated.loop(Animated.timing(d, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: NATIVE }));
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [v, d]);
  return (
    <Animated.View
      style={{
        transform: [
          { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -4, 0, 4, 0] }) },
          { rotate: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: ["-3deg", "2deg", "-2deg", "3deg", "-3deg"] }) },
        ],
      }}
    >
      <MachineSvg />
      <Animated.View style={{ position: "absolute", left: "50%", bottom: 6, marginLeft: -23, transform: [{ translateY: d.interpolate({ inputRange: [0, 0.6, 1], outputRange: [-3, 6, -3] }) }] }}>
        <GoldCapsule />
      </Animated.View>
    </Animated.View>
  );
}

function DrawingView({ onSkip }: { onSkip: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#6E8CE6", alignItems: "center", justifyContent: "center" }}>
      <SafeAreaView edges={["top"]} style={{ position: "absolute", top: 10, right: 22 }}>
        <Pressable onPress={onSkip} style={{ backgroundColor: "rgba(255,255,255,0.25)", paddingHorizontal: 18, paddingVertical: 7, borderRadius: 20 }}>
          <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>跳过</Text>
        </Pressable>
      </SafeAreaView>
      <View style={{ position: "absolute", width: 300, height: 300, borderRadius: 150, backgroundColor: "rgba(255,221,150,0.28)" }} />
      <Text style={{ position: "absolute", top: 150, left: 60, color: "#FFE7A8", fontSize: 22 }}>✦</Text>
      <Text style={{ position: "absolute", top: 320, right: 54, color: "#fff", fontSize: 16 }}>✦</Text>
      <Text style={{ position: "absolute", bottom: 230, left: 70, color: "#FFE7A8", fontSize: 24 }}>✦</Text>
      <ShakingMachine />
      <View style={{ position: "absolute", bottom: 150, alignItems: "center" }}>
        <Text style={{ fontWeight: "800", fontSize: 24, color: "#fff", letterSpacing: 2 }}>正在扭蛋…</Text>
      </View>
    </View>
  );
}

function ResultCard({ r, onPress }: { r: GachaDrawResultItem; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flex: 1, aspectRatio: 0.8, borderRadius: 16, overflow: "hidden", opacity: pressed ? 0.85 : 1 }, rarityBorder(r.rarity), rarityGlow(r.rarity)]}>
      <Image source={{ uri: r.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={120} />
      <View style={{ position: "absolute", top: 5, right: 5, backgroundColor: r.duplicate ? "rgba(90,107,134,0.95)" : "#3CAC79", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7 }}>
        <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>{r.duplicate ? "重复" : "NEW"}</Text>
      </View>
      <View style={{ position: "absolute", top: 5, left: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 11, color: "#fff" }}>🔍</Text>
      </View>
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, paddingVertical: 4, backgroundColor: "rgba(0,0,0,0.42)" }}>
        <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: "800", color: "#fff", textAlign: "center", paddingHorizontal: 4 }}>{r.name}</Text>
      </View>
    </Pressable>
  );
}

function SingleBigCard({ r, onPress }: { r: GachaDrawResultItem; onPress: () => void }) {
  const tierColor = r.rarity === "hidden" ? "#D99A2E" : r.rarity === "rare" ? "#6E8CE6" : "#5A6B86";
  const tierLabel = r.rarity === "hidden" ? "隐藏" : r.rarity === "rare" ? "稀有" : "常规";
  return (
    <View style={{ alignItems: "center", gap: 16 }}>
      <Pressable onPress={onPress} style={({ pressed }) => [{ width: 212, height: 286, borderRadius: 26, overflow: "hidden", borderWidth: 3, borderColor: r.rarity === "hidden" ? "#FFE3A8" : r.rarity === "rare" ? "#A6BCF7" : "rgba(255,255,255,0.5)", opacity: pressed ? 0.9 : 1 }, rarityGlow(r.rarity)]}>
        <Image source={{ uri: r.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
        <View style={{ position: "absolute", top: 8, right: 8, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.42)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }}>
          <Text style={{ fontSize: 11, color: "#fff" }}>🔍</Text>
          <Text style={{ fontSize: 10, color: "#fff", fontWeight: "800" }}>原图</Text>
        </View>
      </Pressable>
      <View style={{ alignItems: "center", gap: 8 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>{r.name}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ backgroundColor: tierColor, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: "#fff" }}>{tierLabel}</Text>
          </View>
          <View style={{ backgroundColor: r.duplicate ? "rgba(90,107,134,0.9)" : "#3CAC79", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: "#fff" }}>{r.duplicate ? "重复" : "NEW"}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function Legend() {
  const dot = (bg: string, label: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View style={{ width: 11, height: 11, borderRadius: 3, backgroundColor: bg }} />
      <Text style={{ fontSize: 10, color: "rgba(255,255,255,0.8)", fontWeight: "700" }}>{label}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", gap: 16 }}>
      {dot("#6C7E9E", "常规")}
      {dot("#6E8CE6", "稀有")}
      {dot("#D99A2E", "隐藏")}
    </View>
  );
}

export default function DrawScreen() {
  const t = useTokens();
  const router = useRouter();
  const { id, mode } = useLocalSearchParams<{ id: string; mode: DrawKind }>();
  const kind = (mode ?? "single") as DrawKind;
  const { draw, canDraw } = useGacha();

  const { data: pool } = useQuery({ queryKey: ["pool", id], queryFn: () => api.getPool(String(id)) });

  const [phase, setPhase] = useState<"loading" | "drawing" | "result" | "error">("loading");
  const [results, setResults] = useState<GachaDrawResultItem[]>([]);
  const [lightbox, setLightbox] = useState<GachaDrawResultItem | null>(null);
  const [err, setErr] = useState("");
  const ranRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function runDraw(p: GachaPool) {
    try {
      const r = draw(p, kind);
      setResults(r);
      setErr("");
      setPhase("drawing");
      timer.current = setTimeout(() => setPhase("result"), 1500);
    } catch (e) {
      setErr((e as Error).message);
      setPhase("error");
    }
  }

  useEffect(() => {
    if (pool && !ranRef.current) {
      ranRef.current = true;
      runDraw(pool);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool]);

  function again() {
    if (!pool) return;
    const c = canDraw(pool, kind);
    if (!c.ok) {
      setErr(c.reason ?? "无法继续");
      setPhase("error");
      return;
    }
    runDraw(pool);
  }

  const done = () => (router.canGoBack() ? router.back() : router.replace("/mall"));

  if (phase === "error") {
    return (
      <View style={{ flex: 1, backgroundColor: "#2C3A66", alignItems: "center", justifyContent: "center", padding: 32 }}>
        <Text style={{ fontSize: 18, fontWeight: "800", color: "#fff", marginBottom: 10 }}>{err || "出错了"}</Text>
        <Pressable onPress={done} style={{ height: 48, paddingHorizontal: 28, borderRadius: 22, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>返回</Text>
        </Pressable>
      </View>
    );
  }

  if (phase === "drawing" || phase === "loading") {
    return <DrawingView onSkip={() => setPhase("result")} />;
  }

  // result
  const single = results.length === 1;
  const newCount = results.filter((r) => !r.duplicate).length;
  const title = single ? "🎉 出货" : `✨ ${kind === "box" ? "整盒" : drawModeLabel[kind]}出货 ✨`;
  const cols = results.length > 6 ? 3 : 2;
  const rows: GachaDrawResultItem[][] = [];
  for (let i = 0; i < results.length; i += cols) rows.push(results.slice(i, i + cols));

  return (
    <View style={{ flex: 1, backgroundColor: "#2C3A66" }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ alignItems: "center", marginTop: 14 }}>
          <Text style={{ fontWeight: "800", fontSize: 28, color: "#fff" }}>{title}</Text>
          <View style={{ marginTop: 8, backgroundColor: "rgba(60,172,121,0.22)", borderWidth: 1, borderColor: "rgba(60,172,121,0.55)", paddingHorizontal: 14, paddingVertical: 4, borderRadius: 18 }}>
            <Text style={{ color: "#7BE3B0", fontWeight: "800", fontSize: 13 }}>本次收集 +{newCount}</Text>
          </View>
        </View>

        {single ? (
          <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 18, paddingBottom: 80 }}>
            <SingleBigCard r={results[0]} onPress={() => setLightbox(results[0])} />
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: "space-evenly", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 88 }}>
            {rows.map((row, ri) => {
              const missing = cols - row.length;
              return (
                <View key={ri} style={{ flexDirection: "row", gap: 10 }}>
                  {missing > 0 ? <View style={{ flex: missing / 2 }} /> : null}
                  {row.map((r, i) => (
                    <ResultCard key={`${r.itemId}-${i}`} r={r} onPress={() => setLightbox(r)} />
                  ))}
                  {missing > 0 ? <View style={{ flex: missing / 2 }} /> : null}
                </View>
              );
            })}
            <Legend />
          </View>
        )}
      </SafeAreaView>

      <SafeAreaView edges={["bottom"]} style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}>
        <View style={{ flexDirection: "row", gap: 11, paddingHorizontal: 22, paddingTop: 8, paddingBottom: 14 }}>
          <Pressable onPress={again} style={{ flex: 1, height: 52, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>再抽一次</Text>
          </Pressable>
          <Pressable onPress={done} style={{ flex: 1, height: 52, borderRadius: 22, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>收下</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {lightbox ? (
        <Pressable
          onPress={() => setLightbox(null)}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,12,28,0.92)", alignItems: "center", justifyContent: "center", paddingHorizontal: 28, zIndex: 100 }}
        >
          <View
            style={[
              { width: "100%", maxWidth: 340, aspectRatio: 0.8, borderRadius: 24, overflow: "hidden", borderWidth: 3, backgroundColor: "#161E36", borderColor: lightbox.rarity === "hidden" ? "#FFE3A8" : lightbox.rarity === "rare" ? "#A6BCF7" : "rgba(255,255,255,0.5)" },
              rarityGlow(lightbox.rarity),
            ]}
          >
            <Image source={{ uri: lightbox.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={140} />
          </View>
          <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800", marginTop: 18 }}>{lightbox.name}</Text>
          <Text style={{ color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: "700", marginTop: 8 }}>轻触任意处关闭</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
