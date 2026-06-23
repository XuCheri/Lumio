import { useEffect, useState } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { shadow, useTokens } from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

/**
 * 扭蛋池详情的「扭蛋机 hero」——还原 Claude Design 萌化稿：
 * glossy SVG 扭蛋机 + 漂浮(bob) + 金光(glow) + 星芒(twinkle) + 掉落胶囊(drop) + 收集进度环 + 出货跑马灯。
 * 用 RN Animated（非 Reanimated）跑循环动画，跨平台/Web 稳。
 */

const NATIVE = Platform.OS !== "web";

function useLoop(duration: number, delay = 0) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(
      Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.inOut(Easing.ease), useNativeDriver: NATIVE }),
    );
    a.start();
    return () => a.stop();
  }, [v, duration, delay]);
  return v;
}

function Sparkle({ top, left, right, size, color, dur }: { top: number; left?: number; right?: number; size: number; color: string; dur: number }) {
  const v = useLoop(dur);
  return (
    <Animated.Text
      style={{
        position: "absolute",
        top,
        left,
        right,
        color,
        fontSize: size,
        opacity: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 1, 0.25] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1, 0.6] }) }],
      }}
    >
      ✦
    </Animated.Text>
  );
}

function CollectionRing({ collected, total }: { collected: number; total: number }) {
  const t = useTokens();
  const pct = total > 0 ? Math.min(1, collected / total) : 0;
  const r = 31;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: 74, height: 74 }}>
      <Svg width={74} height={74} style={{ position: "absolute" }}>
        <Circle cx={37} cy={37} r={r} fill="#fff" stroke="rgba(160,184,240,0.4)" strokeWidth={5} />
        <Circle
          cx={37}
          cy={37}
          r={r}
          fill="none"
          stroke={t.aqua}
          strokeWidth={5}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          strokeLinecap="round"
          transform="rotate(-90 37 37)"
        />
      </Svg>
      <View style={{ width: 74, height: 74, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 9, color: t.fgMuted, fontWeight: "700", lineHeight: 11 }}>收集</Text>
        <Text style={{ fontSize: 15, color: t.aqua, fontWeight: "800" }}>
          {collected}
          <Text style={{ fontSize: 10, color: t.fgMuted }}>/{total}</Text>
        </Text>
      </View>
    </View>
  );
}

export function MachineSvg() {
  return (
    <Svg width={230} height={312} viewBox="0 0 230 312">
      <Defs>
        <RadialGradient id="domeG" cx="40%" cy="32%" r="70%">
          <Stop stopColor="#ffffff" stopOpacity={0.85} />
          <Stop offset={0.55} stopColor="#DCEBFF" stopOpacity={0.5} />
          <Stop offset={1} stopColor="#9FB8F0" stopOpacity={0.35} />
        </RadialGradient>
        <LinearGradient id="bodyG2" x1="0" y1="176" x2="0" y2="292">
          <Stop stopColor="#ffffff" />
          <Stop offset={1} stopColor="#CDE5FF" />
        </LinearGradient>
        <LinearGradient id="bandG" x1="0" y1="0" x2="1" y2="0">
          <Stop stopColor="#5C93EF" />
          <Stop offset={1} stopColor="#2F6FD8" />
        </LinearGradient>
      </Defs>
      <Circle cx={115} cy={98} r={90} fill="url(#domeG)" stroke="#fff" strokeWidth={4} />
      <Circle cx={86} cy={108} r={18} fill="#5C93EF" />
      <Path d="M68 108a18 18 0 0 1 36 0Z" fill="#BCD6FF" />
      <Circle cx={80} cy={100} r={4} fill="#fff" opacity={0.6} />
      <Circle cx={134} cy={92} r={17} fill="#6E8CE6" />
      <Path d="M117 92a17 17 0 0 1 34 0Z" fill="#C6D2F7" />
      <Circle cx={128} cy={85} r={4} fill="#fff" opacity={0.6} />
      <Circle cx={112} cy={134} r={16} fill="#F4C56B" />
      <Path d="M96 134a16 16 0 0 1 32 0Z" fill="#FFE9BD" />
      <Circle cx={106} cy={127} r={3.5} fill="#fff" opacity={0.7} />
      <Circle cx={150} cy={128} r={14} fill="#9FB6F2" />
      <Path d="M136 128a14 14 0 0 1 28 0Z" fill="#D2DDF9" />
      <Circle cx={76} cy={146} r={13} fill="#F4C56B" />
      <Path d="M63 146a13 13 0 0 1 26 0Z" fill="#FFE9BD" />
      <Ellipse cx={86} cy={62} rx={30} ry={18} fill="#fff" opacity={0.55} />
      <Rect x={32} y={176} width={166} height={116} rx={30} fill="url(#bodyG2)" />
      <Rect x={30} y={170} width={170} height={22} rx={11} fill="url(#bandG)" />
      <Circle cx={115} cy={224} r={22} fill="#CDE5FF" stroke="#2F6FD8" strokeWidth={3.5} />
      <Rect x={110} y={208} width={10} height={32} rx={5} fill="#2F6FD8" />
      <Ellipse cx={70} cy={200} rx={14} ry={26} fill="#fff" opacity={0.5} />
      <Rect x={80} y={258} width={70} height={22} rx={11} fill="#16243F" opacity={0.14} />
    </Svg>
  );
}

export function GoldCapsule() {
  return (
    <Svg width={46} height={46} viewBox="0 0 46 46">
      <Circle cx={23} cy={23} r={21} fill="#D99A2E" />
      <Path d="M2 23a21 21 0 0 1 42 0Z" fill="#FFE3A8" />
      <Circle cx={16} cy={15} r={5} fill="#fff" opacity={0.7} />
    </Svg>
  );
}

/** 中奖播报条（放在扭蛋机上方）：左侧「中奖播报」标 + 右侧滚动的最近出货 */
export function WinnerBroadcast() {
  const t = useTokens();
  const [x] = useState(() => new Animated.Value(0));
  const [w, setW] = useState(0);
  const text =
    "156****4063 抽中了 荧光隐藏款 ✨      138****8821 抽中了 水镜壁纸      199****0034 抽中了 浪花镜 ✨";
  useEffect(() => {
    if (w <= 0) return;
    const a = Animated.loop(Animated.timing(x, { toValue: 1, duration: (w + 48) * 22, easing: Easing.linear, useNativeDriver: NATIVE }));
    a.start();
    return () => a.stop();
  }, [x, w]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 18, height: 34, borderRadius: 17, backgroundColor: t.gold + "1A", overflow: "hidden" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12 }}>
        <Text style={{ fontSize: 13 }}>📣</Text>
        <Text style={{ fontSize: 12, fontWeight: "800", color: t.gold }}>中奖播报</Text>
      </View>
      <View style={{ flex: 1, height: "100%", overflow: "hidden", justifyContent: "center" }}>
        <Animated.View style={{ flexDirection: "row", transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, -(w + 48)] }) }] }}>
          <Text onLayout={(e) => setW(e.nativeEvent.layout.width)} numberOfLines={1} style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>
            {text}
          </Text>
          <Text numberOfLines={1} style={{ paddingLeft: 48, fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>
            {text}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}

export function GachaMachineHero({ pool }: { pool: GachaPool }) {
  const t = useTokens();
  const bob = useLoop(3400);
  const glow = useLoop(3000);
  const drop = useLoop(1300);

  return (
    <View style={{ height: 356, overflow: "hidden" }}>
      {/* 池名气泡 */}
      <View style={{ position: "absolute", top: 8, left: 0, right: 0, alignItems: "center", zIndex: 4 }}>
        <View style={[{ backgroundColor: t.surface, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 22, borderWidth: 2, borderColor: "#DCEBFF" }, shadow(t, "sm")]}>
          <Text style={{ fontWeight: "800", fontSize: 16, color: t.aqua, letterSpacing: 0.5 }}>✦ {pool.title} ✦</Text>
        </View>
      </View>

      {/* 星芒 */}
      <Sparkle top={90} left={48} size={18} color="#FFE7A8" dur={1800} />
      <Sparkle top={150} right={44} size={14} color="#fff" dur={2200} />
      <Sparkle top={230} left={36} size={20} color="#FFE7A8" dur={1500} />
      <Sparkle top={120} left={150} size={11} color="#FFF3D0" dur={2000} />
      <Sparkle top={280} right={60} size={15} color="#FFE7A8" dur={1700} />

      {/* 金光 */}
      <Animated.View
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width: 300,
          height: 300,
          marginLeft: -150,
          marginTop: -150,
          zIndex: 1,
          opacity: glow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.55, 1, 0.55] }),
          transform: [{ scale: glow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.08, 1] }) }],
        }}
      >
        <Svg width={300} height={300}>
          <Defs>
            <RadialGradient id="glowG" cx="50%" cy="50%" r="50%">
              <Stop offset={0} stopColor="#FFDD96" stopOpacity={0.45} />
              <Stop offset={0.62} stopColor="#FFDD96" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={150} cy={150} r={150} fill="url(#glowG)" />
        </Svg>
      </Animated.View>

      {/* 收集进度环 */}
      <View style={{ position: "absolute", top: 118, left: 30, zIndex: 5 }}>
        <CollectionRing collected={pool.collectedCount} total={pool.collectionTotal} />
      </View>

      {/* 扭蛋机（漂浮） */}
      <Animated.View
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          marginLeft: -115,
          marginTop: -156,
          zIndex: 3,
          transform: [
            { translateY: bob.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -9, 0] }) },
            { rotate: bob.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["-1.5deg", "1.5deg", "-1.5deg"] }) },
          ],
        }}
      >
        <MachineSvg />
        {/* 掉落金胶囊 */}
        <Animated.View style={{ position: "absolute", left: "50%", bottom: 18, marginLeft: -23, transform: [{ translateY: drop.interpolate({ inputRange: [0, 0.6, 1], outputRange: [-3, 5, -3] }) }] }}>
          <View style={{ position: "absolute", left: "50%", top: "50%", width: 64, height: 64, marginLeft: -32, marginTop: -32 }}>
            <Svg width={64} height={64}>
              <Defs>
                <RadialGradient id="capGlow" cx="50%" cy="50%" r="50%">
                  <Stop offset={0} stopColor="#D99A2E" stopOpacity={0.75} />
                  <Stop offset={0.68} stopColor="#D99A2E" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={32} cy={32} r={32} fill="url(#capGlow)" />
            </Svg>
          </View>
          <GoldCapsule />
        </Animated.View>
      </Animated.View>

    </View>
  );
}
