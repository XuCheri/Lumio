import { useEffect, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";

import { openCustomerService } from "@/lib/support";
import { useGacha } from "@/store/gacha";
import { shadow, useTokens } from "@/theme/tokens";

function FloatBtn({ emoji, label, badge, badgeColor, onPress }: { emoji: string; label: string; badge?: number; badgeColor?: string; onPress: () => void }) {
  const t = useTokens();
  return (
    <Pressable onPress={onPress} style={{ position: "relative" }}>
      <View
        style={[
          { width: 60, height: 60, borderRadius: 30, backgroundColor: "rgba(255,255,255,0.9)", borderWidth: 1.5, borderColor: "#DCEBFF", alignItems: "center", justifyContent: "center" },
          shadow(t, "lg"),
        ]}
      >
        <Text style={{ fontSize: 22, lineHeight: 26 }}>{emoji}</Text>
        <Text style={{ fontSize: 8.5, color: t.fgMuted, fontWeight: "800", marginTop: 1 }}>{label}</Text>
      </View>
      {badge && badge > 0 ? (
        <View style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: badgeColor, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 11 }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** 右下角浮窗：🎒背包（角标=收集数）/ 🛒购物车。bottom 按页面是否有 tab 栏调整。 */
export function FloatingBag({ bottom = 104 }: { bottom?: number }) {
  const t = useTokens();
  const router = useRouter();
  const ownedCount = useGacha((s) => Object.keys(s.owned).length);
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(
      Animated.timing(y, { toValue: 1, duration: 3000, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== "web" }),
    );
    a.start();
    return () => a.stop();
  }, [y]);
  return (
    <Animated.View
      style={{ position: "absolute", right: 16, bottom, gap: 14, transform: [{ translateY: y.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -5, 0] }) }] }}
    >
      <FloatBtn emoji="🎒" label="背包" badge={ownedCount} badgeColor={t.danger} onPress={() => router.push("/backpack" as Href)} />
      <FloatBtn emoji="🛒" label="购物车" badgeColor={t.positive} onPress={() => router.push("/cart" as Href)} />
      <FloatBtn emoji="💬" label="客服" onPress={openCustomerService} />
    </Animated.View>
  );
}

/** 单独的客服悬浮按钮（个人中心等没有背包/购物车的页面用）。 */
export function FloatingService({ bottom = 104 }: { bottom?: number }) {
  return (
    <View style={{ position: "absolute", right: 16, bottom }}>
      <FloatBtn emoji="💬" label="客服" onPress={openCustomerService} />
    </View>
  );
}
