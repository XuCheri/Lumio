import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { LinearGradient } from "expo-linear-gradient";

import { GachaMachine } from "@/components/gacha-machine";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { performDraw } from "@/lib/draw-flow";
import { RARITY_META as RARITY } from "@/lib/rarity";
import { useDrawSession } from "@/store/draw-session";
import { type DrawKind } from "@/store/gacha";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import { drawModeLabel, type GachaDrawResultItem } from "@lumio/shared";

const INK = "#091116";

type Drivers = {
  jostle: Animated.AnimatedInterpolation<number>;
  machineRotate: Animated.AnimatedInterpolation<number>;
  knob: Animated.AnimatedInterpolation<number>;
  drop: Animated.Value;
  crack: Animated.Value;
};

function DrawingView({
  onSkip,
  drivers,
}: {
  onSkip: () => void;
  drivers: Drivers;
}) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <SceneBackground variant="abyss" />
      <SafeAreaView
        edges={["top"]}
        style={{ position: "absolute", top: 10, right: 22, zIndex: 10 }}
      >
        <Pressable
          onPress={onSkip}
          style={{
            backgroundColor: "rgba(255,255,255,0.86)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.94)",
            paddingHorizontal: 18,
            paddingVertical: 8,
            borderRadius: 16,
          }}
        >
          <Text style={{ color: INK, fontSize: 13, fontWeight: "800" }}>
            跳过
          </Text>
        </Pressable>
      </SafeAreaView>
      <View
        style={{
          position: "absolute",
          width: 320,
          height: 320,
          borderRadius: 160,
          backgroundColor: "rgba(255,221,150,0.15)",
        }}
      />
      <Text
        style={{
          position: "absolute",
          top: 150,
          left: 56,
          color: "#FFE7A8",
          fontSize: 22,
        }}
      >
        ✦
      </Text>
      <Text
        style={{
          position: "absolute",
          top: 320,
          right: 50,
          color: "#fff",
          fontSize: 16,
        }}
      >
        ✦
      </Text>
      <Text
        style={{
          position: "absolute",
          bottom: 220,
          left: 64,
          color: "#FFE7A8",
          fontSize: 24,
        }}
      >
        ✦
      </Text>
      <View style={{ marginTop: -24 }}>
        <GachaMachine
          width={236}
          jostle={drivers.jostle}
          machineRotate={drivers.machineRotate}
          knob={drivers.knob}
          drop={drivers.drop}
          crack={drivers.crack}
        />
      </View>
      <View style={{ position: "absolute", bottom: 116, alignItems: "center" }}>
        <Text
          style={{
            fontWeight: "800",
            fontSize: 22,
            fontFamily: displayFont,
            color: "#fff",
            letterSpacing: 2,
          }}
        >
          正在扭蛋…
        </Text>
      </View>
    </View>
  );
}

function ResultCard({
  r,
  onPress,
}: {
  r: GachaDrawResultItem;
  onPress: () => void;
}) {
  const meta = RARITY[r.rarity];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flex: 1,
          aspectRatio: 0.8,
          overflow: "hidden",
          opacity: pressed ? 0.85 : 1,
          backgroundColor: "transparent",
          ...imageCardEdge(17),
        },
      ]}
    >
      <Image
        source={r.thumbUrl}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={120}
      />
      <WhiteEdgeWash radius={17} />
      {/* 稀有度角标 */}
      <View
        style={{
          position: "absolute",
          top: 5,
          left: 5,
          backgroundColor: meta.color,
          paddingHorizontal: 7,
          paddingVertical: 2,
          borderRadius: 7,
        }}
      >
        <Text
          style={{
            fontSize: 9,
            fontWeight: "900",
            color: "#fff",
            letterSpacing: 0.5,
          }}
        >
          {meta.tag}
        </Text>
      </View>
      <View
        style={{
          position: "absolute",
          top: 6,
          right: 6,
          backgroundColor: r.duplicate ? "rgba(9,17,22,0.62)" : "#5BB6D3",
          paddingHorizontal: 7,
          paddingVertical: 2,
          borderRadius: 9,
        }}
      >
        <Text style={{ fontSize: 9, fontWeight: "900", color: "#fff" }}>
          {r.duplicate ? "重复" : "NEW"}
        </Text>
      </View>
      {r.rarity === "hidden" ? (
        <Text
          style={{
            position: "absolute",
            top: 26,
            right: 6,
            fontSize: 13,
            color: "#FFE9A8",
          }}
        >
          ✦
        </Text>
      ) : null}
      <LinearGradient
        colors={imageTitleWashColors}
        locations={[0, 0.68, 1]}
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: "42%",
          justifyContent: "flex-end",
          alignItems: "center",
          paddingVertical: 5,
        }}
      >
        <View style={[imageTextBubbleCompact, { maxWidth: "94%" }]}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 11,
              fontWeight: "800",
              fontFamily: displayFont,
              color: imageTitleInk,
              textAlign: "center",
            }}
          >
            {r.name}
          </Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function SingleBigCard({
  r,
  onPress,
}: {
  r: GachaDrawResultItem;
  onPress: () => void;
}) {
  const meta = RARITY[r.rarity];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          width: 230,
          height: 310,
          overflow: "hidden",
          opacity: pressed ? 0.9 : 1,
          backgroundColor: "transparent",
          ...imageCardEdge(23),
        },
      ]}
    >
      <Image
        source={r.thumbUrl}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={160}
      />
      <WhiteEdgeWash radius={23} />
      {r.rarity === "hidden" ? (
        <Text
          style={{
            position: "absolute",
            top: 10,
            left: 12,
            fontSize: 18,
            color: "#FFE9A8",
          }}
        >
          ✦
        </Text>
      ) : null}
      <View
        style={{
          position: "absolute",
          top: 10,
          right: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          backgroundColor: "rgba(9,17,22,0.52)",
          paddingHorizontal: 9,
          paddingVertical: 5,
          borderRadius: 13,
        }}
      >
        <Text style={{ fontSize: 11, color: "#fff" }}>🔍</Text>
        <Text style={{ fontSize: 10, color: "#fff", fontWeight: "800" }}>
          预览
        </Text>
      </View>
      <LinearGradient
        colors={imageTitleWashColors}
        locations={[0, 0.66, 1]}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "48%",
          justifyContent: "flex-end",
          padding: 18,
          gap: 8,
        }}
      >
        <View
          style={[
            imageTextBubble,
            { alignSelf: "flex-start", maxWidth: "100%" },
          ]}
        >
          <Text
            numberOfLines={1}
            style={{
              fontSize: 22,
              fontWeight: "900",
              fontFamily: displayFont,
              color: imageTitleInk,
            }}
          >
            {r.name}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View
            style={{
              backgroundColor: meta.color,
              paddingHorizontal: 10,
              paddingVertical: 3,
              borderRadius: 12,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "900", color: "#fff" }}>
              {meta.label}
            </Text>
          </View>
          <View
            style={{
              backgroundColor: r.duplicate
                ? "rgba(255,255,255,0.22)"
                : "#5BB6D3",
              paddingHorizontal: 10,
              paddingVertical: 3,
              borderRadius: 12,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "900", color: "#fff" }}>
              {r.duplicate ? "重复" : "NEW"}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </Pressable>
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

  const { data: pool } = useQuery({
    queryKey: ["pool", id],
    queryFn: () => api.getPool(String(id)),
  });

  const [phase, setPhase] = useState<"drawing" | "result" | "error">("drawing");
  const [lightbox, setLightbox] = useState<GachaDrawResultItem | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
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
      Animated.timing(knobV, {
        toValue: 1,
        duration: 450,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(shakeV, {
        toValue: 1,
        duration: 950,
        easing: Easing.linear,
        useNativeDriver: false,
      }),
      Animated.timing(drop, {
        toValue: 1,
        duration: 620,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(crack, {
        toValue: 1,
        duration: 560,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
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

  async function again() {
    if (!pool || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await performDraw(pool, kind);
      if (!r.ok) {
        setErr(r.reason);
        setPhase("error");
        return;
      }
      setPhase("drawing");
    } finally {
      setBusy(false);
    }
  }

  const done = () =>
    router.canGoBack() ? router.back() : router.replace("/mall");

  // 刷新/深链进入：没有抽卡会话，引导回奖池页（不重复扣费）
  if (!session || session.poolId !== id) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <SceneBackground variant="tide" />
        <View
          style={[
            {
              width: "100%",
              maxWidth: 360,
              alignItems: "center",
              backgroundColor: t.glassBg,
              padding: 28,
              ...softCardEdge(21),
            },
          ]}
        >
          <Text style={{ fontSize: 38, color: t.aqua, marginBottom: 10 }}>
            ✦
          </Text>
          <Text
            style={{
              fontSize: 18,
              fontWeight: "800",
              color: t.fg,
              marginBottom: 6,
            }}
          >
            本次抽蛋已结束
          </Text>
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "600",
              color: t.fgMuted,
              marginBottom: 20,
            }}
          >
            请从奖池页重新开始扭蛋～
          </Text>
          <Pressable
            onPress={() =>
              router.replace({
                pathname: "/pool/[id]",
                params: { id: String(id) },
              })
            }
            style={{
              height: 50,
              alignSelf: "stretch",
              borderRadius: 18,
              backgroundColor: INK,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
              回到奖池
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (phase === "error") {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <SceneBackground variant="tide" />
        <View
          style={[
            {
              width: "100%",
              maxWidth: 360,
              alignItems: "center",
              backgroundColor: t.glassBg,
              padding: 28,
              ...softCardEdge(21),
            },
          ]}
        >
          <Text
            style={{
              fontSize: 18,
              fontWeight: "800",
              color: t.fg,
              marginBottom: 18,
            }}
          >
            {err || "出错了"}
          </Text>
          <Pressable
            onPress={done}
            style={{
              height: 50,
              alignSelf: "stretch",
              borderRadius: 18,
              backgroundColor: INK,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
              返回
            </Text>
          </Pressable>
        </View>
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
  const title = single
    ? "本次出货"
    : `${kind === "box" ? "整盒" : drawModeLabel[kind]}出货`;
  const cols = results.length > 6 ? 3 : 2;
  const rows: GachaDrawResultItem[][] = [];
  for (let i = 0; i < results.length; i += cols)
    rows.push(results.slice(i, i + cols));

  return (
    <View style={{ flex: 1 }}>
      <SceneBackground variant="abyss" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ alignItems: "center", marginTop: 14 }}>
          <Text
            style={{
              fontWeight: "800",
              fontSize: 28,
              fontFamily: displayFont,
              color: "#fff",
              textShadowColor: "rgba(91,182,211,0.44)",
              textShadowRadius: 12,
              textShadowOffset: { width: 0, height: 2 },
            }}
          >
            {title}
          </Text>
          <View
            style={{
              marginTop: 5,
            }}
          >
            <Text style={{ color: "#FFE9A8", fontWeight: "900", fontSize: 13 }}>
              本次收集 +{newCount}
            </Text>
          </View>
        </View>

        {single ? (
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              paddingHorizontal: 22,
              paddingBottom: 16,
            }}
          >
            <SingleBigCard
              r={results[0]}
              onPress={() => setLightbox(results[0])}
            />
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: 22,
              paddingTop: 12,
              paddingBottom: 16,
              gap: 10,
            }}
            showsVerticalScrollIndicator={false}
          >
            {rows.map((row, ri) => {
              const missing = cols - row.length;
              return (
                <View key={ri} style={{ flexDirection: "row", gap: 10 }}>
                  {missing > 0 ? <View style={{ flex: missing / 2 }} /> : null}
                  {row.map((r, i) => (
                    <ResultCard
                      key={`${r.itemId}-${i}`}
                      r={r}
                      onPress={() => setLightbox(r)}
                    />
                  ))}
                  {missing > 0 ? <View style={{ flex: missing / 2 }} /> : null}
                </View>
              );
            })}
          </ScrollView>
        )}
      </SafeAreaView>

      <SafeAreaView
        edges={["bottom"]}
        style={{
          backgroundColor: "#F7FBFD",
          borderTopWidth: 1,
          borderTopColor: "rgba(255,255,255,0.96)",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
            paddingTop: 10,
            marginBottom: 2,
          }}
        >
          <Text style={{ color: t.fg, fontWeight: "700", fontSize: 11.5 }}>
            {newCount > 0
              ? `新收集 ${newCount} 件 · 已放入背包`
              : "藏品已放入背包"}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            gap: 11,
            paddingHorizontal: 22,
            paddingTop: 6,
            paddingBottom: 14,
          }}
        >
          <Pressable
            onPress={() => void again()}
            style={{
              flex: 1,
              height: 52,
              borderRadius: 18,
              backgroundColor: "rgba(221,239,246,0.74)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: t.fg, fontWeight: "800", fontSize: 14 }}>
              再抽一次
            </Text>
          </Pressable>
          <Pressable
            onPress={done}
            style={{
              flex: 1,
              height: 52,
              borderRadius: 18,
              backgroundColor: INK,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>
              收下
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {lightbox ? (
        <Pressable
          onPress={() => setLightbox(null)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(8,12,28,0.92)",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 28,
            zIndex: 100,
          }}
        >
          <View
            style={[
              {
                width: "100%",
                maxWidth: 340,
                aspectRatio: 0.8,
                overflow: "hidden",
                backgroundColor: "#0B1D2A",
                ...imageCardEdge(18),
              },
            ]}
          >
            <Image
              source={lightbox.thumbUrl}
              style={{ width: "100%", height: "100%" }}
              contentFit="contain"
              transition={140}
            />
            <WhiteEdgeWash radius={18} />
          </View>
          <Text
            style={{
              color: "#fff",
              fontSize: 18,
              fontWeight: "800",
              marginTop: 18,
            }}
          >
            {lightbox.name}
          </Text>
          <Text
            style={{
              color: "rgba(255,255,255,0.55)",
              fontSize: 12,
              fontWeight: "700",
              marginTop: 8,
            }}
          >
            轻触任意处关闭
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
