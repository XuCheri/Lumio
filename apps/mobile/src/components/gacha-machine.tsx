import {
  forwardRef,
  useEffect,
  useId,
  useState,
  type ComponentProps,
  type ElementRef,
} from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { shadow, useTokens } from "@/theme/tokens";
import type { GachaPool } from "@lumio/shared";

/**
 * 扭蛋机（可动画）—— 还原 Claude Design 导出的 4 状态分层 SVG（idle/shake/dispense/open）。
 * 各部件接受 RN Animated 驱动，由调用方编排：
 *   - machineRotate（整机倾斜·摇蛋）  - knob（旋钮转）
 *   - jostle 0..1（舱内 15 颗胶囊在 idle↔shake 间翻滚）
 *   - drop 0..1（金胶囊从出蛋口落下 + 落地 squash）
 *   - crack 0..1（金壳裂上下两半 + 星芒迸发）
 * SVG 属性动画走 JS driver（react-native-svg 限制），web/原生均稳。
 */

const NATIVE = Platform.OS !== "web";
// react-native 的 Animated 会给被包装组件注入 collapsable，react-native-svg web 端会原样透传到 DOM <g> 而报警；这里在中间层剥掉。
const GBase = forwardRef<
  ElementRef<typeof G>,
  ComponentProps<typeof G> & { collapsable?: boolean }
>(function GBase({ collapsable: _collapsable, ...rest }, ref) {
  return <G ref={ref} {...rest} />;
});
const AG = Animated.createAnimatedComponent(GBase);
const VB_W = 300;
const VB_H = 460;

type Anim = Animated.Value | Animated.AnimatedInterpolation<number>;

// 15 颗胶囊：idle 静止坐标 / shake 散布坐标 + 自转角 / 颜色（gold 带光晕）
type Cap = {
  idle: [number, number];
  shake: [number, number];
  rot: number;
  fill: string;
  gold?: boolean;
};
const CAPS: Cap[] = [
  { idle: [95, 210], shake: [84, 208], rot: -23, fill: "#B79CF5" },
  { idle: [135, 210], shake: [138, 187], rot: -16, fill: "#8B7CE0" },
  { idle: [175, 210], shake: [169, 192], rot: -9, fill: "#7DE3E8" },
  { idle: [213, 208], shake: [221, 195], rot: -2, fill: "#F4A6C4" },
  { idle: [80, 172], shake: [79, 164], rot: 5, fill: "#8FE0BE" },
  { idle: [118, 172], shake: [108, 169], rot: 12, fill: "#F4C56B", gold: true },
  { idle: [150, 173], shake: [154, 149], rot: 19, fill: "#9C7BF0" },
  { idle: [182, 172], shake: [177, 153], rot: -20, fill: "#F4B86B" },
  { idle: [218, 170], shake: [227, 156], rot: -13, fill: "#B9A9EA" },
  { idle: [102, 134], shake: [102, 125], rot: -6, fill: "#7DE3E8" },
  { idle: [140, 132], shake: [131, 128], rot: 1, fill: "#F4A6C4" },
  { idle: [180, 132], shake: [185, 107], rot: 8, fill: "#F4C56B", gold: true },
  { idle: [122, 98], shake: [118, 78], rot: 15, fill: "#B79CF5" },
  { idle: [160, 96], shake: [170, 81], rot: 22, fill: "#8FE0BE" },
  { idle: [142, 72], shake: [143, 62], rot: -17, fill: "#FF9EC1" },
];

function Capsule({
  cap,
  jostle,
  goldId,
}: {
  cap: Cap;
  jostle: Anim;
  goldId: string;
}) {
  const [cx, cy] = cap.idle;
  const dx = cap.shake[0] - cx;
  const dy = cap.shake[1] - cy;
  const transform = jostle.interpolate({
    inputRange: [0, 1],
    outputRange: [
      `translate(0 0) rotate(0 ${cx} ${cy})`,
      `translate(${dx} ${dy}) rotate(${cap.rot} ${cx} ${cy})`,
    ],
  });
  return (
    <AG transform={transform}>
      {cap.gold ? (
        <Circle cx={cx} cy={cy} r={34} fill={`url(#${goldId})`} />
      ) : null}
      <Circle cx={cx} cy={cy} r={23} fill={cap.fill} />
      <Path
        d={`M ${cx - 23} ${cy} A 23 23 0 0 1 ${cx + 23} ${cy} Z`}
        fill="#ffffff"
        opacity={0.28}
      />
      <Path
        d={`M ${cx - 23} ${cy} L ${cx + 23} ${cy}`}
        stroke="rgba(0,0,0,0.10)"
        strokeWidth={1.4}
      />
      <Ellipse
        cx={cx - 8.28}
        cy={cy - 9.66}
        rx={7.82}
        ry={4.6}
        fill="#fff"
        opacity={0.8}
      />
    </AG>
  );
}

export function GachaMachine({
  jostle,
  machineRotate,
  knob,
  drop,
  crack,
  width = 230,
}: {
  jostle: Anim;
  machineRotate?: Anim;
  knob?: Anim;
  drop?: Anim;
  crack?: Anim;
  width?: number;
}) {
  const height = (width * VB_H) / VB_W;
  // 每个实例唯一的渐变/裁剪 id —— 避免同页多台机器时 url(#id) 跨 <svg> 引用串台导致渐变填充失效
  const uid = useId().replace(/:/g, "");
  const gGlass = `glassGrad-${uid}`;
  const gGlassHi = `glassHi-${uid}`;
  const gBody = `bodyGrad-${uid}`;
  const gBand = `bandGrad-${uid}`;
  const gKnob = `knobGrad-${uid}`;
  const gGold = `goldGlow-${uid}`;
  const gBurstGlow = `burstGlow-${uid}`;
  const gBurst = `burstGrad-${uid}`;
  const cDome = `domeClip-${uid}`;
  const [zero] = useState(() => new Animated.Value(0));
  const mRot = machineRotate ?? zero;
  const kRot = knob ?? zero;
  const dp = drop ?? zero;
  const cp = crack ?? zero;

  // 整机倾斜 / 旋钮转：度数值 → transform 字符串（避免 originX/originY 在 web 泄漏 transform-origin）
  const machineTransform = mRot.interpolate({
    inputRange: [-90, 90],
    outputRange: ["rotate(-90 150 410)", "rotate(90 150 410)"],
  });
  const knobTransform = kRot.interpolate({
    inputRange: [0, 360],
    outputRange: ["rotate(0 150 312)", "rotate(360 150 312)"],
  });

  // 金胶囊掉落：从出蛋口 → 落地 overshoot 回弹 + squash（transform 字符串，web/原生通用）
  const dropTransform = dp.interpolate({
    inputRange: [0, 0.6, 0.8, 1],
    outputRange: [
      "translate(150 356)",
      "translate(150 392)",
      "translate(150 384)",
      "translate(150 388)",
    ],
  });
  const dropVis = dp.interpolate({
    inputRange: [0, 0.03, 1],
    outputRange: [0, 1, 1],
  });
  const squashTransform = dp.interpolate({
    inputRange: [0, 0.55, 0.62, 0.72, 1],
    outputRange: [
      "scale(1 1)",
      "scale(1 1)",
      "scale(1 0.78)",
      "scale(1 1.06)",
      "scale(1 1)",
    ],
  });
  // 开壳：整胶囊淡出 → 上下两半分离 + 星芒
  const wholeOp = cp.interpolate({
    inputRange: [0, 0.06, 1],
    outputRange: [1, 0, 0],
  });
  const shellOp = cp.interpolate({
    inputRange: [0, 0.06, 1],
    outputRange: [0, 1, 1],
  });
  const topTransform = cp.interpolate({
    inputRange: [0, 1],
    outputRange: ["translate(0 0) rotate(0)", "translate(0 -26) rotate(-12)"],
  });
  const botTransform = cp.interpolate({
    inputRange: [0, 1],
    outputRange: ["translate(0 0) rotate(0)", "translate(0 26) rotate(10)"],
  });
  const burstTransform = cp.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ["scale(0.2)", "scale(1.15)", "scale(1)"],
  });
  const burstOp = cp.interpolate({
    inputRange: [0, 0.2, 0.85, 1],
    outputRange: [0, 1, 0.9, 0.8],
  });

  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      fill="none"
    >
      <Defs>
        <RadialGradient id={gGlass} cx="38%" cy="30%" r="75%">
          <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.85} />
          <Stop offset="45%" stopColor="#F3E9FF" stopOpacity={0.35} />
          <Stop offset="100%" stopColor="#C9B4F8" stopOpacity={0.22} />
        </RadialGradient>
        <RadialGradient id={gGlassHi} cx="34%" cy="26%" r="40%">
          <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.9} />
          <Stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={gBody} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#CDBBFA" />
          <Stop offset="55%" stopColor="#B79CF5" />
          <Stop offset="100%" stopColor="#9C7BF0" />
        </LinearGradient>
        <LinearGradient id={gBand} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor="#FF9EC1" />
          <Stop offset="50%" stopColor="#9C7BF0" />
          <Stop offset="100%" stopColor="#7DE3E8" />
        </LinearGradient>
        <RadialGradient id={gKnob} cx="40%" cy="34%" r="70%">
          <Stop offset="0%" stopColor="#FFF0F7" />
          <Stop offset="100%" stopColor="#FFD5E9" />
        </RadialGradient>
        <RadialGradient id={gGold} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#F4C56B" stopOpacity={0.85} />
          <Stop offset="100%" stopColor="#F4C56B" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={gBurstGlow} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#FFE7A8" stopOpacity={0.95} />
          <Stop offset="100%" stopColor="#FFE7A8" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={gBurst} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#FFF3D0" />
          <Stop offset="100%" stopColor="#F4C56B" />
        </LinearGradient>
        <ClipPath id={cDome}>
          <Circle cx={150} cy={150} r={104} />
        </ClipPath>
      </Defs>

      <Ellipse
        cx={150}
        cy={414}
        rx={104}
        ry={16}
        fill="#3D2B57"
        opacity={0.12}
      />

      <AG transform={machineTransform}>
        {/* BODY */}
        <G>
          <Rect
            x={54}
            y={236}
            width={192}
            height={172}
            rx={48}
            fill={`url(#${gBody})`}
          />
          <Ellipse
            cx={92}
            cy={320}
            rx={16}
            ry={44}
            fill="#ffffff"
            opacity={0.28}
          />
          <Rect
            x={54}
            y={236}
            width={192}
            height={172}
            rx={48}
            fill="none"
            stroke="#9C7BF0"
            strokeWidth={2}
            opacity={0.35}
          />
        </G>
        {/* BAND */}
        <G>
          <Rect
            x={48}
            y={228}
            width={204}
            height={26}
            rx={13}
            fill={`url(#${gBand})`}
          />
          <Rect
            x={48}
            y={228}
            width={204}
            height={9}
            rx={5}
            fill="#ffffff"
            opacity={0.25}
          />
        </G>
        {/* SLOT */}
        <Rect
          x={118}
          y={352}
          width={64}
          height={24}
          rx={12}
          fill="#3D2B57"
          opacity={0.78}
        />
        <Rect
          x={116}
          y={350}
          width={68}
          height={28}
          rx={14}
          fill="none"
          stroke="#9C7BF0"
          strokeWidth={3}
          opacity={0.5}
        />
        {/* KNOB */}
        <AG transform={knobTransform}>
          <Circle
            cx={150}
            cy={312}
            r={27}
            fill={`url(#${gKnob})`}
            stroke="#9C7BF0"
            strokeWidth={4}
          />
          <Rect x={145} y={290} width={10} height={44} rx={5} fill="#9C7BF0" />
          <Rect x={128} y={307} width={44} height={10} rx={5} fill="#9C7BF0" />
          <Circle
            cx={150}
            cy={312}
            r={7}
            fill="#FFF0F7"
            stroke="#9C7BF0"
            strokeWidth={2.5}
          />
        </AG>

        {/* DOME */}
        <G>
          <Circle cx={150} cy={150} r={104} fill={`url(#${gGlass})`} />
          <G clipPath={`url(#${cDome})`}>
            {CAPS.map((c, i) => (
              <Capsule key={i} cap={c} jostle={jostle} goldId={gGold} />
            ))}
          </G>
          <G>
            <Circle cx={150} cy={150} r={104} fill={`url(#${gGlassHi})`} />
            <Ellipse
              cx={112}
              cy={92}
              rx={36}
              ry={22}
              fill="#ffffff"
              opacity={0.55}
              transform="rotate(-28 112 92)"
            />
          </G>
          <Circle
            cx={150}
            cy={150}
            r={106}
            fill="none"
            stroke="#ffffff"
            strokeWidth={5}
          />
          <Circle
            cx={150}
            cy={150}
            r={106}
            fill="none"
            stroke="#FFD5E9"
            strokeWidth={1.5}
            opacity={0.8}
          />
        </G>
      </AG>

      {/* 掉落 / 开壳 的金胶囊（机身外，不随整机倾斜） */}
      <AG transform={dropTransform} opacity={dropVis}>
        {/* 星芒迸发 */}
        <AG transform={burstTransform} opacity={burstOp}>
          <Circle r={62} fill={`url(#${gBurstGlow})`} />
          <Path
            d="M 0 -58 L 12 -12 L 58 0 L 12 12 L 0 58 L -12 12 L -58 0 L -12 -12 Z"
            fill={`url(#${gBurst})`}
            opacity={0.9}
          />
          <Path
            d="M 0 -42 L 9 -9 L 42 0 L 9 9 L 0 42 L -9 9 L -42 0 L -9 -9 Z"
            transform="rotate(45)"
            fill={`url(#${gBurst})`}
            opacity={0.9}
          />
          <Circle cx={-34} cy={-30} r={3.5} fill="#FFF3D0" />
          <Circle cx={38} cy={-22} r={2.6} fill="#FFE3A8" />
          <Circle cx={28} cy={34} r={3} fill="#FFF3D0" />
          <Circle cx={-30} cy={30} r={2.4} fill="#FFE3A8" />
        </AG>
        {/* 整颗金胶囊（未裂） */}
        <AG transform={squashTransform} opacity={wholeOp}>
          <Circle r={35} fill={`url(#${gGold})`} />
          <Path d="M -26 0 A 26 26 0 0 1 26 0 Z" fill="#F6CE7A" />
          <Path d="M -26 0 A 26 26 0 0 0 26 0 Z" fill="#E8A93C" />
          <Rect x={-26} y={-3} width={52} height={6} rx={3} fill="#D99A2E" />
          <Ellipse
            cx={-10.4}
            cy={-11.7}
            rx={8.84}
            ry={5.72}
            fill="#fff"
            opacity={0.85}
          />
        </AG>
        {/* 裂开的上下两半 */}
        <AG transform={topTransform} opacity={shellOp}>
          <Path d="M -26 0 A 26 26 0 0 1 26 0 Z" fill="#F6CE7A" />
          <Rect x={-26} y={-3} width={52} height={6} rx={3} fill="#D99A2E" />
          <Ellipse
            cx={-10.4}
            cy={-13}
            rx={8.84}
            ry={5.72}
            fill="#fff"
            opacity={0.85}
          />
        </AG>
        <AG transform={botTransform} opacity={shellOp}>
          <Path d="M -26 0 A 26 26 0 0 0 26 0 Z" fill="#E8A93C" />
          <Rect x={-26} y={-3} width={52} height={6} rx={3} fill="#D99A2E" />
        </AG>
      </AG>
    </Svg>
  );
}

function useLoop(duration: number, delay = 0) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration,
        delay,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: NATIVE,
      }),
    );
    a.start();
    return () => a.stop();
  }, [v, duration, delay]);
  return v;
}

function Sparkle({
  top,
  left,
  right,
  size,
  color,
  dur,
}: {
  top: number;
  left?: number;
  right?: number;
  size: number;
  color: string;
  dur: number;
}) {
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
        opacity: v.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0.25, 1, 0.25],
        }),
        transform: [
          {
            scale: v.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0.6, 1, 0.6],
            }),
          },
        ],
      }}
    >
      ✦
    </Animated.Text>
  );
}

function CollectionRing({
  collected,
  total,
}: {
  collected: number;
  total: number;
}) {
  const t = useTokens();
  const pct = total > 0 ? Math.min(1, collected / total) : 0;
  const r = 31;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: 74, height: 74 }}>
      <Svg width={74} height={74} style={{ position: "absolute" }}>
        <Circle
          cx={37}
          cy={37}
          r={r}
          fill="#fff"
          stroke="rgba(160,184,240,0.4)"
          strokeWidth={5}
        />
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
      <View
        style={{
          width: 74,
          height: 74,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          style={{
            fontSize: 9,
            color: t.fgMuted,
            fontWeight: "700",
            lineHeight: 11,
          }}
        >
          收集
        </Text>
        <Text style={{ fontSize: 15, color: t.aqua, fontWeight: "800" }}>
          {collected}
          <Text style={{ fontSize: 10, color: t.fgMuted }}>/{total}</Text>
        </Text>
      </View>
    </View>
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
    const a = Animated.loop(
      Animated.timing(x, {
        toValue: 1,
        duration: (w + 48) * 22,
        easing: Easing.linear,
        useNativeDriver: NATIVE,
      }),
    );
    a.start();
    return () => a.stop();
  }, [x, w]);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        marginHorizontal: 18,
        height: 34,
        borderBottomWidth: 0.7,
        borderStyle: "dashed",
        borderColor: t.glassBorder,
        overflow: "hidden",
      }}
    >
      <View style={{ paddingRight: 14 }}>
        <Text
          style={{
            fontSize: 10,
            fontWeight: "900",
            letterSpacing: 1.5,
            color: t.aqua,
          }}
        >
          LIVE
        </Text>
      </View>
      <View
        style={{
          flex: 1,
          height: "100%",
          overflow: "hidden",
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={{
            flexDirection: "row",
            transform: [
              {
                translateX: x.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -(w + 48)],
                }),
              },
            ],
          }}
        >
          <Text
            onLayout={(e) => setW(e.nativeEvent.layout.width)}
            numberOfLines={1}
            style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}
          >
            {text}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              paddingLeft: 48,
              fontSize: 12,
              color: t.fgMuted,
              fontWeight: "700",
            }}
          >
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
  const sway = useLoop(4200); // 待机：舱内胶囊轻微晃
  const idleJostle = sway.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.16, 0],
  });
  const machineW = 214;
  const machineH = (machineW * VB_H) / VB_W;

  return (
    <View style={{ height: 360, overflow: "hidden" }}>
      {/* 池名气泡 */}
      <View
        style={{
          position: "absolute",
          top: 8,
          left: 0,
          right: 0,
          alignItems: "center",
          zIndex: 6,
        }}
      >
        <View
          style={[
            {
              backgroundColor: t.surface,
              paddingHorizontal: 20,
              paddingVertical: 8,
              borderRadius: 22,
              borderWidth: 2,
              borderColor: "#F3E9FF",
            },
            shadow(t, "sm"),
          ]}
        >
          <Text
            style={{
              fontWeight: "800",
              fontSize: 16,
              color: t.aqua,
              letterSpacing: 0.5,
            }}
          >
            ✦ {pool.title} ✦
          </Text>
        </View>
      </View>

      {/* 星芒 */}
      <Sparkle top={90} left={48} size={18} color="#FFE7A8" dur={1800} />
      <Sparkle top={150} right={44} size={14} color="#fff" dur={2200} />
      <Sparkle top={236} left={36} size={20} color="#FFE7A8" dur={1500} />
      <Sparkle top={120} left={150} size={11} color="#FFF3D0" dur={2000} />
      <Sparkle top={286} right={60} size={15} color="#FFE7A8" dur={1700} />

      {/* 金光 */}
      <Animated.View
        style={{
          position: "absolute",
          top: "46%",
          left: "50%",
          width: 300,
          height: 300,
          marginLeft: -150,
          marginTop: -150,
          zIndex: 1,
          opacity: bob.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [0.55, 0.9, 0.55],
          }),
          transform: [
            {
              scale: bob.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [1, 1.06, 1],
              }),
            },
          ],
        }}
      >
        <Svg width={300} height={300}>
          <Defs>
            <RadialGradient id="heroGlow" cx="50%" cy="50%" r="50%">
              <Stop offset={0} stopColor="#FFDD96" stopOpacity={0.42} />
              <Stop offset={0.62} stopColor="#FFDD96" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={150} cy={150} r={150} fill="url(#heroGlow)" />
        </Svg>
      </Animated.View>

      {/* 收集进度环 */}
      <View style={{ position: "absolute", top: 110, left: 26, zIndex: 5 }}>
        <CollectionRing
          collected={pool.collectedCount}
          total={pool.collectionTotal}
        />
      </View>

      {/* 扭蛋机（待机漂浮 + 舱内轻晃） */}
      <Animated.View
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          marginLeft: -machineW / 2,
          marginTop: -machineH / 2 - 6,
          zIndex: 3,
          transform: [
            {
              translateY: bob.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0, -8, 0],
              }),
            },
            {
              rotate: bob.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: ["-1deg", "1deg", "-1deg"],
              }),
            },
          ],
        }}
      >
        <GachaMachine jostle={idleJostle} width={machineW} />
      </Animated.View>
    </View>
  );
}
