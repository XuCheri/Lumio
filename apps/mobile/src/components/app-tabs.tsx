import { Tabs } from 'expo-router';
import { Home, Library, Palette, Sparkles, UserRound } from 'lucide-react-native';
import { Platform, useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'unspecified' ? 'light' : scheme];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '800',
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: Platform.OS === 'ios' ? 88 : 72,
          paddingTop: 8,
          paddingBottom: Platform.OS === 'ios' ? 24 : 10,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: '发现',
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="gacha"
        options={{
          title: '扭蛋',
          tabBarIcon: ({ color, size }) => <Sparkles color={color} size={size} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: '资产库',
          tabBarIcon: ({ color, size }) => <Library color={color} size={size} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="studio"
        options={{
          title: '画师台',
          tabBarIcon: ({ color, size }) => <Palette color={color} size={size} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: '我的',
          tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} strokeWidth={2.2} />,
        }}
      />
    </Tabs>
  );
}
