import { BarChart3, CalendarClock, CheckCircle2, PackagePlus, Settings, UploadCloud } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, PrimaryButton, SectionHeader, StatTile } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { creatorListings, creatorStats } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function StudioScreen() {
  const theme = useTheme();

  return (
    <LumioScreen hideHeader>
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.kicker, { color: theme.accentViolet }]}>CREATOR ROOM</Text>
          <Text style={[styles.pageName, { color: theme.text }]}>创作小屋</Text>
        </View>
        <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Settings color={theme.text} size={19} strokeWidth={2.2} />
        </Pressable>
      </View>

      <View style={styles.statsRow}>
        {creatorStats.map((stat) => (
          <StatTile key={stat.label} label={stat.label} value={stat.value} />
        ))}
      </View>

      <View style={[styles.creatorCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.creatorMark, { backgroundColor: theme.accentViolet }]}>
          <Text style={styles.creatorMarkText}>L</Text>
        </View>
        <View style={styles.creatorCopy}>
          <Text style={[styles.creatorName, { color: theme.text }]}>水庭 atelier</Text>
          <Text style={[styles.creatorMeta, { color: theme.textSecondary }]}>已认证画师 · 42 个作品 · 18 个扭蛋池</Text>
        </View>
        <Pill tone="positive">结算正常</Pill>
      </View>

      <View style={styles.quickActions}>
        <PrimaryButton icon={<PackagePlus color={theme.background} size={18} strokeWidth={2.4} />} style={styles.quickButton}>
          新建商品
        </PrimaryButton>
        <PrimaryButton icon={<UploadCloud color={theme.background} size={18} strokeWidth={2.4} />} style={styles.quickButton}>
          批量上传
        </PrimaryButton>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="作品与池子" action="管理" />
        {creatorListings.map((listing) => (
          <Pressable key={listing.title} style={[styles.listingRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.listingIcon}>
              {listing.state === '开售中' ? <BarChart3 color={theme.accentWarm} size={20} /> : null}
              {listing.state === '审核通过' ? <CheckCircle2 color={theme.positive} size={20} /> : null}
              {listing.state === '待补授权' ? <CalendarClock color={theme.accentGold} size={20} /> : null}
            </View>
            <View style={styles.listingCopy}>
              <Text style={[styles.listingTitle, { color: theme.text }]}>{listing.title}</Text>
              <Text style={[styles.listingMeta, { color: theme.textSecondary }]}>{listing.state} · {listing.value}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={[styles.settlementPanel, { backgroundColor: theme.surfaceMuted }]}>
        <View style={styles.settlementTop}>
          <Text style={[styles.settlementTitle, { color: theme.text }]}>下次结算</Text>
          <Pill tone="gold">T+7</Pill>
        </View>
        <Text style={[styles.settlementValue, { color: theme.accentWarm }]}>¥7,286.40</Text>
        <Text style={[styles.settlementMeta, { color: theme.textSecondary }]}>6 月 18 日 · 12 笔订单</Text>
      </View>
    </LumioScreen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  kicker: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '900',
    letterSpacing: 0,
  },
  pageName: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '900',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  creatorCard: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  creatorMark: {
    width: 52,
    height: 52,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorMarkText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
  },
  creatorCopy: {
    flex: 1,
  },
  creatorName: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '900',
  },
  creatorMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  quickActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  quickButton: {
    flex: 1,
  },
  sectionGap: {
    gap: Spacing.three,
  },
  listingRow: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  listingIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.medium,
    backgroundColor: 'rgba(255, 127, 168, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listingCopy: {
    flex: 1,
  },
  listingTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '900',
  },
  listingMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  settlementPanel: {
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  settlementTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  settlementTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '800',
  },
  settlementValue: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '900',
  },
  settlementMeta: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
});
