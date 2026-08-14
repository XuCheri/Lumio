import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import {
  Home,
  Sparkles,
  Users,
  Stamp,
  UserRound,
  type LucideIcon,
} from "lucide-react-native";

import { useTokens } from "@/theme/tokens";

function TabIcon({
  Icon,
  color,
  focused,
}: {
  Icon: LucideIcon;
  color: string;
  focused: boolean;
}) {
  return (
    <View
      style={{
        width: 38,
        height: 30,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      }}
    >
      <Icon color={color} size={19} strokeWidth={focused ? 2.5 : 1.9} />
      <View
        style={{
          width: focused ? 12 : 3,
          height: 2,
          borderRadius: 2,
          backgroundColor: focused ? color : "transparent",
        }}
      />
    </View>
  );
}

export default function TabsLayout() {
  const t = useTokens();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.aqua,
        tabBarInactiveTintColor: t.fgMuted,
        tabBarLabelStyle: { fontSize: 9, fontWeight: "700", paddingTop: 1 },
        tabBarItemStyle: { paddingTop: 2, paddingBottom: 2 },
        tabBarStyle: {
          position: "absolute",
          backgroundColor: "#F7FBFD",
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: "#D8EBF2",
          borderRadius: 26,
          height: Platform.OS === "ios" ? 84 : 70,
          marginHorizontal: 16,
          marginBottom: Platform.OS === "ios" ? 12 : 10,
          paddingTop: 8,
          paddingHorizontal: 4,
          paddingBottom: Platform.OS === "ios" ? 22 : 9,
          shadowColor: "#7AAFC0",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.12,
          shadowRadius: 18,
          elevation: 12,
          zIndex: 100,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "首页",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Home} color={color as string} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="mall"
        options={{
          title: "扭蛋商城",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              Icon={Sparkles}
              color={color as string}
              focused={focused}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: "动态社区",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Users} color={color as string} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="watermark"
        options={{
          title: "水印坊",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Stamp} color={color as string} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "个人中心",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              Icon={UserRound}
              color={color as string}
              focused={focused}
            />
          ),
        }}
      />
    </Tabs>
  );
}
