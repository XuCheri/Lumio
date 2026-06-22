import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import { Home, Sparkles, Users, Stamp, UserRound, type LucideIcon } from "lucide-react-native";

import { shadow, useTokens } from "@/theme/tokens";

function TabIcon({ Icon, color, focused, glow }: { Icon: LucideIcon; color: string; focused: boolean; glow: string }) {
  return (
    <View
      style={{
        width: 34,
        height: 28,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 12,
        backgroundColor: focused ? glow + "29" : "transparent",
      }}
    >
      <Icon color={color} size={20} strokeWidth={focused ? 2.6 : 2.1} />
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
        tabBarLabelStyle: { fontSize: 10, fontWeight: "800", paddingTop: 2 },
        tabBarStyle: {
          position: "absolute",
          backgroundColor: t.surface,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: t.border,
          borderRadius: 24,
          ...shadow(t, "lg"),
          height: Platform.OS === "ios" ? 84 : 70,
          marginHorizontal: 10,
          marginBottom: Platform.OS === "ios" ? 12 : 10,
          paddingTop: 8,
          paddingHorizontal: 4,
          paddingBottom: Platform.OS === "ios" ? 22 : 10,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "首页",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Home} color={color as string} focused={focused} glow={t.aqua} />
          ),
        }}
      />
      <Tabs.Screen
        name="mall"
        options={{
          title: "扭蛋商城",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Sparkles} color={color as string} focused={focused} glow={t.violet} />
          ),
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: "动态社区",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Users} color={color as string} focused={focused} glow={t.warm} />
          ),
        }}
      />
      <Tabs.Screen
        name="watermark"
        options={{
          title: "水印坊",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Stamp} color={color as string} focused={focused} glow={t.aqua} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "个人中心",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={UserRound} color={color as string} focused={focused} glow={t.gold} />
          ),
        }}
      />
    </Tabs>
  );
}
