import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

const sparkleBackground = require("../../assets/backgrounds/lumio-sparkle-bg.png");

/** 全站背景：使用用户提供的浅蓝手绘星光底图。 */
export function SceneBackground({
  variant = "tide",
}: {
  variant?: "abyss" | "tide";
}) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}
    >
      <Image
        source={sparkleBackground}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="center"
        cachePolicy="memory-disk"
      />
      {variant === "abyss" ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: "rgba(30,67,84,0.14)" },
          ]}
        />
      ) : null}
    </View>
  );
}
