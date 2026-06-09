import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight } from 'lucide-react-native';

import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type LumioScreenProps = {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  hideHeader?: boolean;
  children: ReactNode;
};

export function LumioScreen({ eyebrow, title, subtitle, right, hideHeader = false, children }: LumioScreenProps) {
  const theme = useTheme();

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.scrollContent}
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator={false}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.inner}>
          {hideHeader ? null : (
            <View style={styles.header}>
              <View style={styles.headerText}>
                {eyebrow ? <Text style={[styles.eyebrow, { color: theme.accent }]}>{eyebrow}</Text> : null}
                {title ? <Text style={[styles.title, { color: theme.text }]}>{title}</Text> : null}
                {subtitle ? (
                  <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</Text>
                ) : null}
              </View>
              {right}
            </View>
          )}
          {children}
        </View>
      </SafeAreaView>
    </ScrollView>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
      {action ? (
        <Pressable style={styles.sectionAction}>
          <Text style={[styles.sectionActionText, { color: theme.accent }]}>{action}</Text>
          <ChevronRight color={theme.accent} size={14} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Pill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'aqua' | 'warm' | 'violet' | 'gold' | 'positive';
}) {
  const theme = useTheme();
  const colors = {
    neutral: [theme.surfaceMuted, theme.textSecondary],
    aqua: ['rgba(95, 199, 199, 0.16)', theme.accent],
    warm: ['rgba(255, 127, 168, 0.18)', theme.accentWarm],
    violet: ['rgba(167, 139, 250, 0.16)', theme.accentViolet],
    gold: ['rgba(245, 168, 95, 0.18)', theme.accentGold],
    positive: ['rgba(88, 185, 133, 0.16)', theme.positive],
  } as const;
  const [backgroundColor, color] = colors[tone];

  return (
    <View style={[styles.pill, { backgroundColor }]}>
      <Text style={[styles.pillText, { color }]} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

export function PrimaryButton({
  children,
  icon,
  style,
}: {
  children: ReactNode;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Pressable style={({ pressed }) => [styles.primaryButton, { backgroundColor: theme.text }, style, pressed && styles.pressed]}>
      {icon}
      <Text style={[styles.primaryButtonText, { color: theme.background }]}>{children}</Text>
    </Pressable>
  );
}

export function QuietButton({
  children,
  icon,
  style,
}: {
  children: ReactNode;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.quietButton,
        { backgroundColor: theme.surface, borderColor: theme.border },
        style,
        pressed && styles.pressed,
      ]}>
      {icon}
      <Text style={[styles.quietButtonText, { color: theme.text }]}>{children}</Text>
    </Pressable>
  );
}

export function StatTile({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.statTile, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.statValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: BottomTabInset + Spacing.five,
  },
  safe: {
    width: '100%',
    alignItems: 'center',
  },
  inner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: 18,
    paddingTop: 12,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  headerText: {
    flex: 1,
    gap: Spacing.one,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 31,
    lineHeight: 36,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '800',
  },
  sectionAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sectionActionText: {
    fontSize: 13,
    fontWeight: '800',
  },
  pill: {
    minHeight: 30,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.medium,
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
  },
  primaryButton: {
    minHeight: 46,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '800',
  },
  quietButton: {
    minHeight: 46,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  quietButtonText: {
    fontSize: 15,
    fontWeight: '800',
  },
  statTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: 4,
  },
  statValue: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '900',
  },
  statLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
