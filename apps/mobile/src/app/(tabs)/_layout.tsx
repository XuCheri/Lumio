import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import { Sparkles, Users, Stamp, UserRound, type LucideIcon } from "lucide-react-native";

import { useTokens } from "@/theme/tokens";

function TabIcon({ Icon, color, focused, glow }: { Icon: LucideIcon; color: string; focused: boolean; glow: string }) {
  return (
    <View
      style={{
        width: 38,
        height: 30,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 14,
        backgroundColor: focused ? glow : "transparent",
      }}
    >
      <Icon color={color} size={21} strokeWidth={focused ? 2.6 : 2.1} />
    </View>
  );
}

export default function TabsLayout() {
  const t = useTokens();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.fg,
        tabBarInactiveTintColor: t.fgMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "800", paddingTop: 2 },
        tabBarStyle: {
          position: "absolute",
          backgroundColor: t.surface,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: t.border,
          borderRadius: 24,
          height: Platform.OS === "ios" ? 84 : 70,
          marginHorizontal: 12,
          marginBottom: Platform.OS === "ios" ? 12 : 10,
          paddingTop: 8,
          paddingBottom: Platform.OS === "ios" ? 22 : 10,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "扭蛋",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Sparkles} color={color as string} focused={focused}glow="rgba(167,139,250,0.18)" />
          ),
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: "社区",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Users} color={color as string} focused={focused}glow="rgba(255,122,162,0.18)" />
          ),
        }}
      />
      <Tabs.Screen
        name="watermark"
        options={{
          title: "水印坊",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Stamp} color={color as string} focused={focused}glow="rgba(79,184,184,0.18)" />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "我的",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={UserRound} color={color as string} focused={focused}glow="rgba(240,168,95,0.20)" />
          ),
        }}
      />
    </Tabs>
  );
}
