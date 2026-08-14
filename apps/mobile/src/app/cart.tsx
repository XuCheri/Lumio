import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

/** 购物车（占位 · 直购下单上线后接入）。 */
export default function CartScreen() {
  const t = useTokens();
  const router = useRouter();
  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top"]}>
        <View
          style={{ height: 48, alignItems: "center", justifyContent: "center" }}
        >
          <Pressable
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/mall")
            }
            hitSlop={10}
            style={{
              position: "absolute",
              left: 22,
              width: 38,
              height: 38,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronLeft size={20} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text
            style={{
              fontWeight: "800",
              fontSize: 18,
              fontFamily: displayFont,
              color: t.fg,
            }}
          >
            购物车
          </Text>
        </View>
      </SafeAreaView>
      <View
        style={{ flex: 1, justifyContent: "center", paddingHorizontal: 22 }}
      >
        <Pressable
          onPress={() => router.replace("/mall")}
          style={({ pressed }) => ({
            height: 300,
            overflow: "hidden",
            backgroundColor: "rgba(255,255,255,0.18)",
            opacity: pressed ? 0.82 : 1,
            ...softCardEdge(23),
          })}
        >
          <Image
            source={require("../../assets/gacha/pool-mint-candy.jpg")}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
          />
          <LinearGradient
            colors={["transparent", "rgba(7,17,22,0.12)", "rgba(7,17,22,0.88)"]}
            locations={[0.34, 0.58, 1]}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              justifyContent: "flex-end",
              padding: 22,
            }}
          >
            <WhiteEdgeWash radius={23} />
            <Text
              style={{
                color: "#fff",
                fontSize: 24,
                fontWeight: "900",
                fontFamily: displayFont,
                textShadowColor: "rgba(0,0,0,0.28)",
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 7,
              }}
            >
              购物车暂时是空的
            </Text>
            <Text
              style={{
                color: "rgba(255,255,255,0.74)",
                fontSize: 11.5,
                fontWeight: "700",
                marginTop: 6,
              }}
            >
              直购下单功能开发中 · 轻触回到扭蛋商城
            </Text>
          </LinearGradient>
        </Pressable>
      </View>
    </View>
  );
}
