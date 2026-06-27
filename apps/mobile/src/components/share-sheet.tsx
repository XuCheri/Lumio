import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTokens } from "@/theme/tokens";

const CHANNELS: { key: string; label: string; emoji: string; bg: string }[] = [
  { key: "wechat", label: "微信", emoji: "💬", bg: "#07C160" },
  { key: "moments", label: "朋友圈", emoji: "🌈", bg: "#3CAC79" },
  { key: "qq", label: "QQ", emoji: "🐧", bg: "#12B7F5" },
  { key: "copy", label: "复制链接", emoji: "🔗", bg: "#EAF2FF" },
];

/** 分享面板（底部弹窗，mock）。onShare 回传渠道 key。 */
export function ShareSheet({ visible, onClose, onShare }: { visible: boolean; onClose: () => void; onShare?: (key: string) => void }) {
  const t = useTokens();
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Pressable
      onPress={onClose}
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(22,36,63,0.5)", justifyContent: "flex-end", zIndex: 100 }}
    >
      <Pressable
        onPress={(e) => e.stopPropagation()}
        style={{ backgroundColor: t.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 16, paddingBottom: insets.bottom + 20 }}
      >
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: t.border, alignSelf: "center", marginBottom: 16 }} />
        <Text style={{ fontWeight: "800", fontSize: 16, color: t.fg, textAlign: "center", marginBottom: 20 }}>分享到</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-around", marginBottom: 22 }}>
          {CHANNELS.map((c) => (
            <Pressable key={c.key} onPress={() => { onShare?.(c.key); onClose(); }} style={{ alignItems: "center", gap: 8 }}>
              <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: c.bg, alignItems: "center", justifyContent: "center", borderWidth: c.key === "copy" ? 1 : 0, borderColor: t.border }}>
                <Text style={{ fontSize: 24 }}>{c.emoji}</Text>
              </View>
              <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>{c.label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={onClose} style={{ height: 50, borderRadius: 16, backgroundColor: t.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontWeight: "800", fontSize: 15, color: t.fgMuted }}>取消</Text>
        </Pressable>
      </Pressable>
    </Pressable>
  );
}
