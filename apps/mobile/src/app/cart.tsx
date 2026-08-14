import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  useTokens,
} from "@/theme/tokens";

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
            ...imageCardEdge(23),
          })}
        >
          <Image
            source={require("../../assets/gacha/pool-mint-candy.jpg")}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
          />
          <LinearGradient
            colors={imageTitleWashColors}
            locations={[0.56, 0.8, 1]}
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
            <View
              style={[
                imageTextBubble,
                { alignSelf: "flex-start", maxWidth: "100%" },
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: imageTitleInk,
                  fontSize: 24,
                  fontWeight: "900",
                  fontFamily: displayFont,
                }}
              >
                购物车暂时是空的
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: imageTitleMuted,
                  fontSize: 11.5,
                  fontWeight: "700",
                  marginTop: 6,
                }}
              >
                直购下单功能开发中 · 轻触回到扭蛋商城
              </Text>
            </View>
          </LinearGradient>
        </Pressable>
      </View>
    </View>
  );
}
