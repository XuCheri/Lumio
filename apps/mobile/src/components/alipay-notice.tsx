import { Alert, Linking, Platform, Pressable, Text } from "react-native";
import { useTokens } from "@/theme/tokens";

export function AlipayNotice() {
  const t = useTokens();
  if (Platform.OS !== "android") return null;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => {
        void Linking.openURL(
          "https://opendocs.alipay.com/open/54/01g6qm",
        ).catch(() =>
          Alert.alert("暂时无法打开", "请稍后重试查看支付宝隐私说明。"),
        );
      }}
      style={{ paddingVertical: 8, alignItems: "center" }}
    >
      <Text style={{ color: t.aqua, fontSize: 12 }}>支付宝隐私说明</Text>
    </Pressable>
  );
}
