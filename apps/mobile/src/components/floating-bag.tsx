import { Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";

import { useAssetLibrary } from "@/hooks/use-asset-library";
import { openCustomerService } from "@/lib/support";
import { useGacha } from "@/store/gacha";
import { useTokens } from "@/theme/tokens";

function FloatBtn({
  emoji,
  label,
  badge,
  badgeColor,
  onPress,
}: {
  emoji: string;
  label: string;
  badge?: number;
  badgeColor?: string;
  onPress: () => void;
}) {
  const t = useTokens();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      accessibilityLabel={label}
      style={{ position: "relative" }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: "rgba(255,255,255,0.42)",
          borderWidth: 0.5,
          borderColor: t.glassBorder,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontSize: 17, lineHeight: 21 }}>{emoji}</Text>
      </View>
      {badge && badge > 0 ? (
        <View
          style={{
            position: "absolute",
            top: -4,
            right: -4,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 5,
            borderRadius: 9,
            backgroundColor: badgeColor,
            borderWidth: 1.5,
            borderColor: t.surface,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text testID="library-backpack-badge" style={{ color: "#fff", fontWeight: "800", fontSize: 9.5 }}>
            {badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** 右下角浮窗：🎒背包（角标=收集数）/ 💬客服。bottom 按页面是否有 tab 栏调整。（🛒购物车随直购一期隐藏） */
export function FloatingBag({ bottom = 104 }: { bottom?: number }) {
  const t = useTokens();
  const router = useRouter();
  const localOwnedCount = useGacha((s) => Object.keys(s.owned).length);
  const assetsQuery = useAssetLibrary({}, 1);
  const ownedCount = assetsQuery.account.isRealApi
    ? assetsQuery.data?.pages[0]?.stats.uniqueItems
    : localOwnedCount;
  return (
    <View
      style={{
        position: "absolute",
        right: 16,
        bottom,
        gap: 10,
      }}
    >
      <FloatBtn
        emoji="🎒"
        label="背包"
        badge={ownedCount}
        badgeColor={t.danger}
        onPress={() => router.push("/backpack" as Href)}
      />
      <FloatBtn emoji="💬" label="客服" onPress={openCustomerService} />
    </View>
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
