import { Image } from 'expo-image';
import { BadgeCheck, Download, FileArchive, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, PrimaryButton, QuietButton, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { entitlements } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function LibraryScreen() {
  const theme = useTheme();

  return (
    <LumioScreen
      eyebrow="Library"
      title="资产库"
      subtitle="所有已购内容、授权证明、下载凭证和文件校验都集中保存。">
      <View style={[styles.licensePanel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.licenseIcon}>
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
        <SectionHeader title="交付能力" />
        <View style={styles.deliveryGrid}>
          <View style={[styles.deliveryTile, { backgroundColor: theme.surfaceMuted }]}>
            <FileArchive color={theme.accentViolet} size={20} strokeWidth={2.4} />
            <Text style={[styles.deliveryTitle, { color: theme.text }]}>大文件续传</Text>
            <Text style={[styles.deliveryMeta, { color: theme.textSecondary }]}>PSD / Live2D 包可恢复下载。</Text>
          </View>
          <View style={[styles.deliveryTile, { backgroundColor: theme.surfaceMuted }]}>
            <KeyRound color={theme.accentGold} size={20} strokeWidth={2.4} />
            <Text style={[styles.deliveryTitle, { color: theme.text }]}>短期签名链接</Text>
            <Text style={[styles.deliveryMeta, { color: theme.textSecondary }]}>过期后从资产库安全刷新。</Text>
          </View>
        </View>
      </View>
    </LumioScreen>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: 'rgba(38, 122, 82, 0.14)',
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
  deliveryGrid: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  deliveryTile: {
    flex: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  deliveryTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  deliveryMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
});
