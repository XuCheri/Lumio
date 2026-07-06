import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { LinearGradient } from "expo-linear-gradient";

import { GachaMachine } from "@/components/gacha-machine";
import { SceneBackground } from "@/components/scene-bg";
import { api } from "@/lib/api";
import { performDraw } from "@/lib/draw-flow";
import { useDrawSession } from "@/store/draw-session";
import { type DrawKind } from "@/store/gacha";
import { gradients, useTokens } from "@/theme/tokens";
import { drawModeLabel, type GachaDrawResultItem, type Rarity } from "@lumio/shared";

const web = Platform.OS === "web";

// 稀有度：SSR(hidden)=闪金 / SR(rare)=薰衣草 / R(normal)=水色浅
function rarityBorder(r: Rarity) {
  return r === "hidden"
    ? { borderWidth: 3, borderColor: "#F4C95D" }
    : r === "rare"
      ? { borderWidth: 2.5, borderColor: "#B79CF5" }
      : { borderWidth: 2, borderColor: "#CDE7EA" };
}
function rarityGlow(r: Rarity): any {
  if (!web) return null;
  return r === "hidden"
    ? { boxShadow: "0 0 22px rgba(244,201,93,0.9)" }
    : r === "rare"
      ? { boxShadow: "0 0 14px rgba(183,156,245,0.7)" }
      : null;
}
const RARITY = {
  hidden: { label: "SSR · 隐藏", tag: "SSR", color: "#F4C95D" },
  rare: { label: "SR · 稀有", tag: "SR", color: "#9C7BF0" },
  normal: { label: "R · 常规", tag: "R", color: "#7FA3AC" },
} as const;

type Drivers = {
  jostle: Animated.AnimatedInterpolation<number>;
  machineRotate: Animated.AnimatedInterpolation<number>;
  knob: Animated.AnimatedInterpolation<number>;
  drop: Animated.Value;
  crack: Animated.Value;
};

function DrawingView({ onSkip, drivers }: { onSkip: () => void; drivers: Drivers }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <SceneBackground variant="abyss" />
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
  const meta = RARITY[r.rarity];
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flex: 1, aspectRatio: 0.8, borderRadius: 16, overflow: "hidden", opacity: pressed ? 0.85 : 1, backgroundColor: "#fff" }, rarityBorder(r.rarity), rarityGlow(r.rarity)]}>
      <Image source={{ uri: r.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={120} />
      {/* 稀有度角标 */}
      <View style={{ position: "absolute", top: 5, left: 5, backgroundColor: meta.color, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 }}>
        <Text style={{ fontSize: 9, fontWeight: "900", color: "#fff", letterSpacing: 0.5 }}>{meta.tag}</Text>
      </View>
      <View style={{ position: "absolute", top: 5, right: 5, backgroundColor: r.duplicate ? "rgba(61,43,87,0.6)" : "#FF5C90", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7 }}>
        <Text style={{ fontSize: 9, fontWeight: "900", color: "#fff" }}>{r.duplicate ? "重复" : "NEW"}</Text>
      </View>
      {r.rarity === "hidden" ? <Text style={{ position: "absolute", top: 26, right: 6, fontSize: 13, color: "#FFE9A8" }}>✦</Text> : null}
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, paddingVertical: 4, backgroundColor: "rgba(61,43,87,0.5)" }}>
        <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: "800", color: "#fff", textAlign: "center", paddingHorizontal: 4 }}>{r.name}</Text>
      </View>
    </Pressable>
  );
}

function SingleBigCard({ r, onPress }: { r: GachaDrawResultItem; onPress: () => void }) {
  const meta = RARITY[r.rarity];
  // SSR 走金/幻彩渐变描边，其余用实色描边
  const frameColors: readonly [string, string, ...string[]] =
    r.rarity === "hidden" ? gradients.holo : r.rarity === "rare" ? ["#B79CF5", "#9C7BF0"] : ["#CDE7EA", "#CDE7EA"];
  return (
    <View style={{ alignItems: "center", gap: 16 }}>
      <LinearGradient colors={frameColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ padding: 3.5, borderRadius: 26 }, rarityGlow(r.rarity)]}>
        <Pressable onPress={onPress} style={({ pressed }) => [{ width: 212, height: 286, borderRadius: 23, overflow: "hidden", opacity: pressed ? 0.9 : 1, backgroundColor: "#fff" }]}>
          <Image source={{ uri: r.thumbUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
          {r.rarity === "hidden" ? <Text style={{ position: "absolute", top: 8, left: 10, fontSize: 18, color: "#FFE9A8" }}>✦</Text> : null}
          <View style={{ position: "absolute", top: 8, right: 8, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(61,43,87,0.5)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }}>
            <Text style={{ fontSize: 11, color: "#fff" }}>🔍</Text>
            <Text style={{ fontSize: 10, color: "#fff", fontWeight: "800" }}>原图</Text>
          </View>
        </Pressable>
      </LinearGradient>
      <View style={{ alignItems: "center", gap: 8 }}>
        <Text style={{ fontSize: 22, fontWeight: "900", color: "#fff" }}>{r.name}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ backgroundColor: meta.color, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: "900", color: "#fff" }}>{meta.label}</Text>
          </View>
          <View style={{ backgroundColor: r.duplicate ? "rgba(255,255,255,0.22)" : "#FF5C90", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: "900", color: "#fff" }}>{r.duplicate ? "重复" : "NEW"}</Text>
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
      {dot("#CDE7EA", "R 常规")}
      {dot("#B79CF5", "SR 稀有")}
      {dot("#F4C95D", "SSR 隐藏")}
    </View>
  );
}

export default function DrawScreen() {
  const t = useTokens();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  // 真实抽卡在进入本页之前完成（lib/draw-flow），这里只播动画+展示 drawSession 的结果。
  // 刷新/深链时 session 为空 → 引导回奖池页，不会重复扣费。
  const session = useDrawSession((s) => s.session);
  const kind: DrawKind = session?.kind ?? "single";

  const { data: pool } = useQuery({ queryKey: ["pool", id], queryFn: () => api.getPool(String(id)) });

  const [phase, setPhase] = useState<"drawing" | "result" | "error">("drawing");
  const [lightbox, setLightbox] = useState<GachaDrawResultItem | null>(null);
  const [err, setErr] = useState("");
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

  // session.seq 变化（首抽/再抽）→ 播放对应结果的动画（结果本身直接读 session，不复制进 state）
  useEffect(() => {
    if (!session || session.poolId !== id) return;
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
    return () => {
      animRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.seq]);

  function again() {
    if (!pool) return;
    // 与首抽同一入口：绑定/会员配额/余额校验 + 真实扣费 + 更新 session（触发上面的 effect 重播动画）
    const r = performDraw(pool, kind);
    if (!r.ok) {
      setErr(r.reason);
      setPhase("error");
      return;
    }
    setPhase("drawing");
  }

  const done = () => (router.canGoBack() ? router.back() : router.replace("/mall"));

  // 刷新/深链进入：没有抽卡会话，引导回奖池页（不重复扣费）
  if (!session || session.poolId !== id) {
    return (
      <View style={{ flex: 1, backgroundColor: "#2C3A66", alignItems: "center", justifyContent: "center", padding: 32 }}>
        <Text style={{ fontSize: 40, marginBottom: 10 }}>🥚</Text>
        <Text style={{ fontSize: 16, fontWeight: "800", color: "#fff", marginBottom: 6 }}>本次抽蛋已结束</Text>
        <Text style={{ fontSize: 12.5, fontWeight: "600", color: "rgba(255,255,255,0.8)", marginBottom: 18 }}>请从奖池页重新开始扭蛋～</Text>
        <Pressable
          onPress={() => router.replace({ pathname: "/pool/[id]", params: { id: String(id) } })}
          style={{ height: 48, paddingHorizontal: 28, borderRadius: 22, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>回到奖池</Text>
        </Pressable>
      </View>
    );
  }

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

  if (phase === "drawing") {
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
  const results = session.results;
  const single = results.length === 1;
  const newCount = results.filter((r) => !r.duplicate).length;
  const title = single ? "🎉 出货" : `✨ ${kind === "box" ? "整盒" : drawModeLabel[kind]}出货 ✨`;
  const cols = results.length > 6 ? 3 : 2;
  const rows: GachaDrawResultItem[][] = [];
  for (let i = 0; i < results.length; i += cols) rows.push(results.slice(i, i + cols));

  return (
    <View style={{ flex: 1 }}>
      <SceneBackground variant="abyss" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ alignItems: "center", marginTop: 14 }}>
          <Text style={{ fontWeight: "900", fontSize: 28, color: "#fff", textShadowColor: "rgba(120,60,150,0.5)", textShadowRadius: 12, textShadowOffset: { width: 0, height: 2 } }}>{title}</Text>
          <View style={{ marginTop: 8, backgroundColor: "rgba(244,201,93,0.2)", borderWidth: 1, borderColor: "rgba(244,201,93,0.6)", paddingHorizontal: 14, paddingVertical: 4, borderRadius: 18 }}>
            <Text style={{ color: "#FFE9A8", fontWeight: "900", fontSize: 13 }}>本次收集 +{newCount}</Text>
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginBottom: 4 }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#8FD9E6", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 13 }}>💧</Text>
          </View>
          <Text style={{ color: "rgba(255,255,255,0.85)", fontWeight: "800", fontSize: 11.5 }}>露米:{newCount > 0 ? "恭喜收获新藏品~" : "再试试手气吧~"}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 11, paddingHorizontal: 22, paddingTop: 6, paddingBottom: 14 }}>
          <Pressable onPress={again} style={{ flex: 1, height: 52, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>再抽一次</Text>
          </Pressable>
          <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ flex: 1, borderRadius: 22 }}>
            <Pressable onPress={done} style={{ height: 52, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#6b4a10", fontWeight: "900", fontSize: 16 }}>收下 ♡</Text>
            </Pressable>
          </LinearGradient>
        </View>
      </SafeAreaView>

      {lightbox ? (
        <Pressable
          onPress={() => setLightbox(null)}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,12,28,0.92)", alignItems: "center", justifyContent: "center", paddingHorizontal: 28, zIndex: 100 }}
        >
          <View
            style={[
              { width: "100%", maxWidth: 340, aspectRatio: 0.8, borderRadius: 24, overflow: "hidden", borderWidth: 3, backgroundColor: "#241B4A", borderColor: lightbox.rarity === "hidden" ? "#F4C95D" : lightbox.rarity === "rare" ? "#B79CF5" : "rgba(255,255,255,0.5)" },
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
