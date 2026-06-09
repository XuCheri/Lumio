import { Image } from 'expo-image';
import { BadgeCheck, Bell, Download, RefreshCw, Search, ShieldCheck } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, PrimaryButton, QuietButton, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { entitlements } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function LibraryScreen() {
  const theme = useTheme();

  return (
    <LumioScreen hideHeader>
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.kicker, { color: theme.accent }]}>MY COLLECTION</Text>
          <Text style={[styles.pageName, { color: theme.text }]}>收藏柜</Text>
        </View>
        <View style={styles.topActions}>
          <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Search color={theme.text} size={19} strokeWidth={2.2} />
          </Pressable>
          <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Bell color={theme.text} size={19} strokeWidth={2.2} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.licensePanel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.licenseIcon, { backgroundColor: 'rgba(88, 185, 133, 0.16)' }]}>
          <ShieldCheck color={theme.positive} size={24} strokeWidth={2.4} />
        </View>
        <View style={styles.licenseCopy}>
          <Text style={[styles.licenseTitle, { color: theme.text }]}>授权证明已同步</Text>
          <Text style={[styles.licenseMeta, { color: theme.textSecondary }]}>3 个作品 · 5 个文件包 · 最近校验 2 分钟前</Text>
        </View>
      </View>

      <View style={styles.filterRow}>
        <Pill tone="aqua">全部</Pill>
        <Pill>原图</Pill>
        <Pill>PSD</Pill>
        <Pill>Live2D</Pill>
        <Pill>水印</Pill>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="已购作品" action="批量管理" />
        {entitlements.map((asset) => (
          <Pressable key={asset.id} style={[styles.assetRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Image source={{ uri: asset.image }} style={styles.assetImage} contentFit="cover" transition={180} />
            <View style={styles.assetContent}>
              <Text style={[styles.assetTitle, { color: theme.text }]} numberOfLines={1}>
                {asset.title}
              </Text>
              <Text style={[styles.assetMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                {asset.type} · {asset.license}
              </Text>
              <View style={styles.assetStatus}>
                <BadgeCheck color={theme.positive} size={14} strokeWidth={2.4} />
                <Text style={[styles.assetStatusText, { color: theme.positive }]}>{asset.status}</Text>
              </View>
            </View>
            <Download color={theme.text} size={20} strokeWidth={2.4} />
          </Pressable>
        ))}
      </View>

      <View style={styles.actionsRow}>
        <PrimaryButton icon={<Download color={theme.background} size={18} strokeWidth={2.4} />} style={styles.actionButton}>
          下载队列
        </PrimaryButton>
        <QuietButton icon={<RefreshCw color={theme.text} size={18} strokeWidth={2.4} />} style={styles.actionButton}>
          刷新链接
        </QuietButton>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="最近下载" action="全部记录" />
        {[
          { name: '蓝花海雾头像包', time: '今天 18:20', state: '已完成' },
          { name: '夜蝶 Live2D 素材', time: '昨天 22:14', state: '链接有效' },
        ].map((item) => (
          <Pressable key={item.name} style={[styles.downloadRow, { backgroundColor: theme.surfaceMuted }]}>
            <View style={[styles.downloadDot, { backgroundColor: item.state === '已完成' ? theme.positive : theme.accentGold }]} />
            <View style={styles.downloadCopy}>
              <Text style={[styles.downloadName, { color: theme.text }]} numberOfLines={1}>{item.name}</Text>
              <Text style={[styles.downloadMeta, { color: theme.textSecondary }]}>{item.time} · {item.state}</Text>
            </View>
          </Pressable>
        ))}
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
  topActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  licensePanel: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    gap: Spacing.three,
    alignItems: 'center',
  },
  licenseIcon: {
    width: 48,
    height: 48,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  licenseCopy: {
    flex: 1,
  },
  licenseTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '900',
  },
  licenseMeta: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  sectionGap: {
    gap: Spacing.three,
  },
  assetRow: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  assetImage: {
    width: 76,
    height: 76,
    borderRadius: Radius.medium,
  },
  assetContent: {
    flex: 1,
    gap: 4,
  },
  assetTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '900',
  },
  assetMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  assetStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  assetStatusText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  actionButton: {
    flex: 1,
  },
  downloadRow: {
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  downloadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  downloadCopy: {
    flex: 1,
  },
  downloadName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  downloadMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
});
