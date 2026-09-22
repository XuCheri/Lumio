import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import Constants from "expo-constants";
import { ArrowUpRight } from "lucide-react-native";

import {
  AuthBackHeader,
  AuthScreen,
  FormMessage,
  PageTitle,
} from "@/components/auth";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import appConfig from "../../app.json";

const WEBSITE = "https://litewater.cn/";
const EMAIL = "xucheri@litewater.cn";

function ContactRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const t = useTokens();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}：${value}`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 16,
        borderTopWidth: 1,
        borderTopColor: t.border,
      }}
    >
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={{ fontSize: 12, color: t.fgMuted }}>{label}</Text>
        <Text style={{ fontSize: 14, fontWeight: "700", color: t.aqua }}>
          {value}
        </Text>
      </View>
      <ArrowUpRight size={18} color={t.aqua} />
    </Pressable>
  );
}

export default function AboutScreen() {
  const t = useTokens();
  const [error, setError] = useState("");
  const version = Constants.expoConfig?.version ?? appConfig.expo.version;

  async function openContact(url: string, message: string) {
    setError("");
    try {
      await Linking.openURL(url);
    } catch {
      setError(message);
    }
  }

  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="关于光与水" />

      <View style={{ alignItems: "center", gap: 10, paddingBottom: 28 }}>
        <Text
          style={{
            fontSize: 36,
            fontWeight: "800",
            letterSpacing: 5,
            color: t.aqua,
          }}
        >
          LUMIO
        </Text>
        <Text
          style={{
            fontSize: 22,
            fontWeight: "800",
            fontFamily: displayFont,
            color: t.fg,
          }}
        >
          光与水
        </Text>
        <Text style={{ fontSize: 13, color: t.fgMuted }}>版本 {version}</Text>
        <Text
          style={{
            fontSize: 13,
            lineHeight: 21,
            color: t.fgMuted,
            textAlign: "center",
          }}
        >
          发现原创作品，记录创作灵感。{"\n"}
          原创图片扭蛋与水印流程创作、分享和复用。
        </Text>
      </View>

      <View
        style={[
          { backgroundColor: t.glassBg, paddingHorizontal: 16 },
          softCardEdge(20),
        ]}
      >
        <View style={{ paddingVertical: 18, gap: 8 }}>
          <Text style={{ fontSize: 12, color: t.fgMuted }}>开发与运营主体</Text>
          <Text
            selectable
            style={{
              fontSize: 15,
              fontWeight: "700",
              lineHeight: 24,
              color: t.fg,
            }}
          >
            光栖水野（河北）文化传媒有限公司
          </Text>
        </View>
        <ContactRow
          label="官方网站"
          value={WEBSITE}
          onPress={() => void openContact(WEBSITE, "无法打开官网，请在浏览器访问 https://litewater.cn/")}
        />
        <ContactRow
          label="联系邮箱"
          value={EMAIL}
          onPress={() => void openContact(`mailto:${EMAIL}`, `无法打开邮件应用，请发送邮件至 ${EMAIL}`)}
        />
      </View>

      {error ? (
        <View style={{ marginTop: 16 }}>
          <FormMessage>{error}</FormMessage>
        </View>
      ) : null}
    </AuthScreen>
  );
}
