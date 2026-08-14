import { type ReactElement } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

import { softCardEdge, useTokens } from "@/theme/tokens";

function WechatIcon() {
  return (
    <Svg width={54} height={54} viewBox="0 0 56 56">
      <Circle cx={28} cy={28} r={28} fill="#07C160" />
      <G transform="translate(16 16)">
        <Path
          d="M9 4C5.1 4 2 6.6 2 9.9c0 1.9 1.1 3.6 2.7 4.7L4 17l2.6-1.3c.8.2 1.6.3 2.4.3h.5a5 5 0 0 1-.2-1.4C9.3 11 12.3 8.6 16 8.6h.6C16 5.9 12.9 4 9 4Z"
          fill="#fff"
        />
        <Path
          d="M22 14.8c0-2.6-2.6-4.8-5.8-4.8s-5.8 2.1-5.8 4.8 2.6 4.8 5.8 4.8c.7 0 1.3-.1 1.9-.3L20 20.5l-.5-1.6c1.5-.9 2.5-2.3 2.5-4.1Z"
          fill="#fff"
        />
      </G>
    </Svg>
  );
}

function MomentsIcon() {
  return (
    <Svg width={54} height={54} viewBox="0 0 56 56">
      <Defs>
        <LinearGradient id="momentsGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FF6584" />
          <Stop offset="0.35" stopColor="#FFC24B" />
          <Stop offset="0.7" stopColor="#3CAC79" />
          <Stop offset="1" stopColor="#5C93EF" />
        </LinearGradient>
      </Defs>
      <Circle cx={28} cy={28} r={28} fill="url(#momentsGrad)" />
      <Rect x={16} y={21} width={24} height={16} rx={4} fill="#fff" />
      <Rect x={23} y={18} width={10} height={5} rx={2} fill="#fff" />
      <Circle
        cx={28}
        cy={29}
        r={5}
        fill="none"
        stroke="#3CAC79"
        strokeWidth={2.4}
      />
    </Svg>
  );
}

function QQIcon() {
  return (
    <Svg width={54} height={54} viewBox="0 0 56 56">
      <Circle cx={28} cy={28} r={28} fill="#12B7F5" />
      <G transform="translate(16 16)">
        <Path
          d="M12 3C8.4 3 5.5 6 5.5 10.5c0 1.7-.4 2.4-.9 3.3-.5.9-1.1 1.9-1.1 3.4C3.5 19 5 20 6.4 20c.7 0 1.4-.3 1.9-.8.9.4 2.1.7 3.7.7s2.8-.3 3.7-.7c.5.5 1.2.8 1.9.8 1.4 0 2.9-1 2.9-2.8 0-1.5-.6-2.5-1.1-3.4-.5-.9-.9-1.6-.9-3.3C18.5 6 15.6 3 12 3Z"
          fill="#fff"
        />
        <Circle cx="9.4" cy="9.6" r="1.2" fill="#12B7F5" />
        <Circle cx="14.6" cy="9.6" r="1.2" fill="#12B7F5" />
      </G>
    </Svg>
  );
}

function CopyIcon() {
  const t = useTokens();
  return (
    <Svg width={54} height={54} viewBox="0 0 56 56">
      <Circle
        cx={28}
        cy={28}
        r={27}
        fill={t.surfaceMuted}
        stroke={t.border}
        strokeWidth={1}
      />
      <G transform="translate(16 16)">
        <Path
          d="M9 15l6-6M10 6l1-1a4 4 0 0 1 6 6l-1 1M14 18l-1 1a4 4 0 0 1-6-6l1-1"
          stroke={t.aqua}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </G>
    </Svg>
  );
}

const CHANNELS: { key: string; label: string; Icon: () => ReactElement }[] = [
  { key: "wechat", label: "微信", Icon: WechatIcon },
  { key: "moments", label: "朋友圈", Icon: MomentsIcon },
  { key: "qq", label: "QQ", Icon: QQIcon },
  { key: "copy", label: "复制链接", Icon: CopyIcon },
];

/** 分享面板（底部弹窗，mock）。onShare 回传渠道 key。 */
export function ShareSheet({
  visible,
  onClose,
  onShare,
}: {
  visible: boolean;
  onClose: () => void;
  onShare?: (key: string) => void;
}) {
  const t = useTokens();
  if (!visible) return null;
  return (
    <Pressable
      onPress={onClose}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(18,46,60,0.34)",
        justifyContent: "flex-end",
        zIndex: 100,
      }}
    >
      <Pressable
        onPress={(e) => e.stopPropagation()}
        style={[
          {
            backgroundColor: t.glassBg,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            borderWidth: 1.5,
            borderBottomWidth: 0,
            borderColor: "rgba(255,255,255,0.78)",
          },
          softCardEdge(26),
          {
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
            borderBottomWidth: 0,
          },
        ]}
      >
        <SafeAreaView edges={["bottom"]}>
          <View
            style={{ paddingHorizontal: 22, paddingTop: 16, paddingBottom: 16 }}
          >
            <View
              style={{
                width: 48,
                height: 5,
                borderRadius: 3,
                backgroundColor: t.water,
                alignSelf: "center",
                marginBottom: 16,
                opacity: 0.7,
              }}
            />
            <Text
              style={{
                fontWeight: "800",
                fontSize: 16,
                color: t.fg,
                textAlign: "center",
                marginBottom: 20,
              }}
            >
              分享到
            </Text>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                marginBottom: 22,
              }}
            >
              {CHANNELS.map((c) => (
                <Pressable
                  key={c.key}
                  onPress={() => {
                    onShare?.(c.key);
                    onClose();
                  }}
                  style={{ alignItems: "center", gap: 8 }}
                >
                  <c.Icon />
                  <Text
                    style={{
                      fontSize: 12,
                      color: t.fgMuted,
                      fontWeight: "700",
                    }}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={onClose}
              style={{
                height: 50,
                borderRadius: 17,
                backgroundColor: t.surfaceMuted,
                borderWidth: 1,
                borderColor: t.glassBorder,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{ fontWeight: "800", fontSize: 15, color: t.fgMuted }}
              >
                取消
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Pressable>
    </Pressable>
  );
}
