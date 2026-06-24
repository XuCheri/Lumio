import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { GachaMachine } from "@/components/gacha-machine";
import { api } from "@/lib/api";
import { useGacha, type DrawKind } from "@/store/gacha";
import { useMembership } from "@/store/membership";
import { useTokens } from "@/theme/tokens";
import { drawModeLabel, type GachaDrawResultItem, type GachaPool, type Rarity } from "@lumio/shared";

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

type Drivers = {
  jostle: Animated.AnimatedInterpolation<number>;
  machineRotate: Animated.AnimatedInterpolation<number>;
  knob: Animated.AnimatedInterpolation<number>;
  drop: Animated.Value;
  crack: Animated.Value;
};

function DrawingView({ onSkip, drivers }: { onSkip: () => void; drivers: Drivers }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#26335C", alignItems: "center", justifyContent: "center" }}>
      <SafeAreaView edges={["top"]} style={{ position: "absolute", top: 10, right: 22, zIndex: 10 }}>
        <Pressable onPress={onSkip} style={{ backgroundColor: "rgba(255,255,255,0.22)", paddingHorizontal: 18, paddingVertical: 7, borderRadius: 20 }}>
          <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>跳过</Text>
        </Pressable>
      </SafeAreaView>
      <View style={{ position: "absolute", width: 320, height: 320, borderRadius: 160, backgroundColor: "rgba(255,221,150,0.15)" }} />
      <Text style={{ position: "absolute", top: 150, left: 56, color: "#FFE7A8", fontSize: 22 }}>✦</Text>
      <Text style={{ position: "absolute", top: 320, right: 50, color: "#fff", fontSize: 16 }}>✦</Text>
      <Text style={{ position: "absolute", bottom: 220, left: 64, color: "#FFE7A8", fontSize: 24 }}>✦</Text>
      <View style={{ marginTop: -24 }}>
        <GachaMachine width={236} jostle={drivers.jostle} machineRotate={drivers.machineRotate} knob={drivers.knob} drop={drivers.drop} crack={drivers.crack} />
      </View>
      <View style={{ position: "absolute", bottom: 116, alignItems: "center" }}>
        <Text style={{ fontWeight: "800", fontSize: 22, color: "#fff", letterSpacing: 2 }}>正在扭蛋…</Text>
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
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  // 抽卡动画驱动：蓄力(knob) → 摇蛋(shake) → 出货(drop) → 开壳(crack)
  const [knobV] = useState(() => new Animated.Value(0));
  const [shakeV] = useState(() => new Animated.Value(0));
  const [drop] = useState(() => new Animated.Value(0));
  const [crack] = useState(() => new Animated.Value(0));
  const drivers: Drivers = {
    knob: knobV.interpolate({ inputRange: [0, 1], outputRange: [0, 34] }),
    machineRotate: shakeV.interpolate({
      inputRange: [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87, 1],
      outputRange: [0, -4, 4, -4, 4, -4, 4, -2, 0],
    }),
    jostle: shakeV.interpolate({
      inputRange: [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87, 1],
      outputRange: [0, 1, 0.3, 1, 0.4, 1, 0.3, 0.55, 0],
    }),
    drop,
    crack,
  };

  function runDraw(p: GachaPool) {
    try {
      const r = draw(p, kind);
      setResults(r);
      setErr("");
      setPhase("drawing");
      knobV.setValue(0);
      shakeV.setValue(0);
      drop.setValue(0);
      crack.setValue(0);
      const seq = Animated.sequence([
        Animated.timing(knobV, { toValue: 1, duration: 450, easing: Easing.in(Easing.cubic), useNativeDriver: false }),
        Animated.timing(shakeV, { toValue: 1, duration: 950, easing: Easing.linear, useNativeDriver: false }),
        Animated.timing(drop, { toValue: 1, duration: 620, easing: Easing.out(Easing.quad), useNativeDriver: false }),
        Animated.timing(crack, { toValue: 1, duration: 560, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      ]);
      animRef.current = seq;
      seq.start(({ finished }) => {
        if (finished) setPhase("result");
      });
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
      animRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool]);

  function again() {
    if (!pool) return;
    // 免费池（每日免费扭蛋）再抽一次走会员配额
    if (pool.unitPrice.amount === 0) {
      if (!useMembership.getState().consumeFreeDraw()) {
        setErr("今日免费扭蛋次数已用完");
        setPhase("error");
        return;
      }
      runDraw(pool);
      return;
    }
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
    return (
      <DrawingView
        onSkip={() => {
          animRef.current?.stop();
          setPhase("result");
        }}
        drivers={drivers}
      />
    );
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
