import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";

import { E } from "@/components/watermark/theme";
import { softCardEdge } from "@/theme/tokens";

/** 微信内置浏览器导出兜底：展示成品图让用户长按保存（a[download] 被微信屏蔽） */
export function SaveImageSheet({
  url,
  onClose,
}: {
  url: string;
  onClose: () => void;
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 60,
        backgroundColor: "rgba(0,0,0,0.9)",
        alignItems: "center",
        justifyContent: "center",
        padding: 22,
      }}
    >
      <View
        style={[
          { width: "100%", height: "70%", overflow: "hidden" },
          softCardEdge(16),
        ]}
      >
        <Image
          source={{ uri: url }}
          style={{ width: "100%", height: "100%" }}
          contentFit="contain"
        />
      </View>
      <Text
        style={{
          color: "#fff",
          fontSize: 15,
          fontWeight: "900",
          marginTop: 16,
        }}
      >
        长按图片保存到相册
      </Text>
      <Text
        style={{
          color: E.muted,
          fontSize: 12,
          fontWeight: "600",
          marginTop: 4,
        }}
      >
        微信内不支持直接下载，长按上方图片选择「保存图片」
      </Text>
      <Pressable
        onPress={onClose}
        style={{
          marginTop: 18,
          paddingHorizontal: 26,
          paddingVertical: 11,
          borderRadius: 10,
          backgroundColor: E.chip,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.58)",
        }}
      >
        <Text style={{ color: E.text, fontSize: 14, fontWeight: "800" }}>
          完成
        </Text>
      </Pressable>
    </View>
  );
}
