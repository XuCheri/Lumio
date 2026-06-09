import { BarChart3, CalendarClock, CheckCircle2, PackagePlus, UploadCloud } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, PrimaryButton, SectionHeader, StatTile } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { creatorListings, creatorStats } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function StudioScreen() {
  const theme = useTheme();

  return (
    <LumioScreen
      eyebrow="Studio"
      title="画师台"
      subtitle="从上架、扭蛋池、文件交付到收益结算，给创作者完整经营工具。">
      <View style={styles.statsRow}>
        {creatorStats.map((stat) => (
          <StatTile key={stat.label} label={stat.label} value={stat.value} />
        ))}
      </View>

      <View style={[styles.creatorCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.creatorMark}>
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
              {listing.state === '开售中' ? <BarChart3 color={theme.accent} size={20} /> : null}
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
        <Text style={[styles.settlementTitle, { color: theme.text }]}>下次结算</Text>
        <Text style={[styles.settlementValue, { color: theme.accentWarm }]}>¥7,286.40</Text>
        <Text style={[styles.settlementMeta, { color: theme.textSecondary }]}>售后保护期结束后自动进入可提现余额，退款扣回单独展示。</Text>
      </View>
    </LumioScreen>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: '#0B8F87',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorMarkText: {
    color: '#FFF9F0',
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
    backgroundColor: 'rgba(11, 143, 135, 0.12)',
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
