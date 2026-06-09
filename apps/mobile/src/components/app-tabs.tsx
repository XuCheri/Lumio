import { Tabs } from 'expo-router';
import { Compass, Library, Palette, Sparkles, UserRound, type LucideIcon } from 'lucide-react-native';
import { Platform, StyleSheet, View, useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

type TabGlyphProps = {
  color: string;
  focused: boolean;
  Icon: LucideIcon;
  accent: string;
  glow: string;
};

function TabGlyph({ color, focused, Icon, accent, glow }: TabGlyphProps) {
  return (
    <View style={styles.glyphBox}>
      <View style={[styles.activeWash, focused && { backgroundColor: glow, borderColor: accent }]}>
        <Icon color={focused ? accent : color} size={21} strokeWidth={focused ? 2.65 : 2.15} />
      </View>
      {focused ? <View style={[styles.activeDot, { backgroundColor: accent }]} /> : null}
    </View>
  );
}

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'unspecified' ? 'light' : scheme];
  const tabMeta = {
    index: { Icon: Compass, accent: colors.accentWarm, glow: 'rgba(255, 127, 168, 0.18)' },
    gacha: { Icon: Sparkles, accent: colors.accentViolet, glow: 'rgba(167, 139, 250, 0.18)' },
    library: { Icon: Library, accent: colors.accent, glow: 'rgba(95, 199, 199, 0.18)' },
    studio: { Icon: Palette, accent: colors.accentGold, glow: 'rgba(245, 168, 95, 0.20)' },
    profile: { Icon: UserRound, accent: colors.accentWarm, glow: 'rgba(255, 127, 168, 0.14)' },
  } as const;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '800',
          paddingTop: 2,
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: 'transparent',
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 24,
          height: Platform.OS === 'ios' ? 86 : 72,
          marginHorizontal: 12,
          marginBottom: Platform.OS === 'ios' ? 10 : 8,
          paddingTop: 7,
          paddingBottom: Platform.OS === 'ios' ? 22 : 9,
          position: 'absolute',
          boxShadow: '0 12px 28px rgba(121, 76, 112, 0.14)',
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: '发现',
          tabBarIcon: ({ color, focused }) => <TabGlyph color={String(color)} focused={focused} {...tabMeta.index} />,
        }}
      />
      <Tabs.Screen
        name="gacha"
        options={{
          title: '扭蛋',
          tabBarIcon: ({ color, focused }) => <TabGlyph color={String(color)} focused={focused} {...tabMeta.gacha} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: '资产库',
          tabBarIcon: ({ color, focused }) => <TabGlyph color={String(color)} focused={focused} {...tabMeta.library} />,
        }}
      />
      <Tabs.Screen
        name="studio"
        options={{
          title: '画师台',
          tabBarIcon: ({ color, focused }) => <TabGlyph color={String(color)} focused={focused} {...tabMeta.studio} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: '我的',
          tabBarIcon: ({ color, focused }) => <TabGlyph color={String(color)} focused={focused} {...tabMeta.profile} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  glyphBox: {
    width: 42,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeWash: {
    width: 34,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    bottom: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
