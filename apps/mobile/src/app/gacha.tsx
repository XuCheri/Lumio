import { Image } from 'expo-image';
import { Coins, Eye, Gem, Info, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, PrimaryButton, QuietButton, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { gachaPool } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function GachaScreen() {
  const theme = useTheme();

  return (
    <LumioScreen
      eyebrow="Gacha"
      title="透明扭蛋"
      subtitle="每个池子的概率、库存、重复处理和抽取记录都在购买前展示。">
      <View style={styles.poolHero}>
        <Image source={gachaPool.cover} style={styles.cover} contentFit="cover" transition={180} />
        <View style={styles.coverShade} />
        <View style={styles.poolHeroContent}>
          <Pill tone="violet">概率版本 V3</Pill>
          <Text style={styles.poolTitle}>{gachaPool.title}</Text>
          <Text style={styles.poolMeta}>{gachaPool.creator} · {gachaPool.price} · {gachaPool.endTime}</Text>
          <View style={styles.heroButtonRow}>
            <PrimaryButton icon={<Sparkles color={theme.background} size={18} strokeWidth={2.4} />} style={styles.flexButton}>
              单抽
            </PrimaryButton>
            <QuietButton icon={<Gem color={theme.text} size={18} strokeWidth={2.4} />} style={styles.flexButton}>
              十连
            </QuietButton>
          </View>
        </View>
      </View>

      <View style={[styles.collectionPanel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.collectionHeader}>
          <View>
            <Text style={[styles.panelTitle, { color: theme.text }]}>全收集进度</Text>
            <Text style={[styles.panelMeta, { color: theme.textSecondary }]}>{gachaPool.progress}</Text>
          </View>
          <Pill tone="positive">可补差价</Pill>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.progressFill, { backgroundColor: theme.accent }]} />
        </View>
        <Text style={[styles.duplicateText, { color: theme.textSecondary }]}>{gachaPool.duplicatePolicy}</Text>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="概率与库存" action="公开记录" />
        {gachaPool.items.map((item) => (
          <View key={item.name} style={[styles.rateRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.rateNameWrap}>
              <Text style={[styles.rateName, { color: theme.text }]}>{item.name}</Text>
              <Text style={[styles.rateMeta, { color: theme.textSecondary }]}>{item.rarity} · 剩余 {item.stock}</Text>
            </View>
            <Text style={[styles.rateValue, { color: item.rarity === '隐藏' ? theme.accentWarm : theme.accent }]}>{item.rate}</Text>
          </View>
        ))}
      </View>

      <View style={styles.resultSection}>
        <SectionHeader title="抽取体验" />
        <View style={styles.resultGrid}>
          {['未拥有', '已拥有', '隐藏款', '兑换光屑'].map((label, index) => (
            <Pressable
              key={label}
              style={[
                styles.resultTile,
                {
                  backgroundColor: index === 2 ? 'rgba(217, 84, 63, 0.16)' : theme.surface,
                  borderColor: index === 2 ? theme.accentWarm : theme.border,
                },
              ]}>
              {index === 0 ? <Eye color={theme.accent} size={18} /> : null}
              {index === 1 ? <ShieldCheck color={theme.positive} size={18} /> : null}
              {index === 2 ? <Gem color={theme.accentWarm} size={18} /> : null}
              {index === 3 ? <RotateCcw color={theme.accentViolet} size={18} /> : null}
              <Text style={[styles.resultLabel, { color: theme.text }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.compliancePanel, { backgroundColor: theme.surfaceMuted }]}>
        <Info color={theme.accentGold} size={18} strokeWidth={2.4} />
        <Text style={[styles.complianceText, { color: theme.text }]}>
          抽取前冻结余额，抽取完成后同时写入订单、账务、权益和概率快照。
        </Text>
      </View>
      <View style={[styles.compliancePanel, { backgroundColor: theme.surfaceMuted }]}>
        <Coins color={theme.accent} size={18} strokeWidth={2.4} />
        <Text style={[styles.complianceText, { color: theme.text }]}>
          支持直付和钱包余额，iOS/Android 支付渠道由后端适配，不影响抽取一致性。
        </Text>
      </View>
    </LumioScreen>
  );
}

const styles = StyleSheet.create({
  poolHero: {
    minHeight: 430,
    borderRadius: Radius.medium,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  cover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  coverShade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
  },
  poolHeroContent: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  poolTitle: {
    color: '#FFF9F0',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '900',
  },
  poolMeta: {
    color: '#F0DED2',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  heroButtonRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  flexButton: {
    flex: 1,
  },
  collectionPanel: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  collectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  panelTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
  },
  panelMeta: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  progressTrack: {
    height: 8,
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  progressFill: {
    width: '66%',
    height: '100%',
  },
  duplicateText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
  sectionGap: {
    gap: Spacing.three,
  },
  rateRow: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  rateNameWrap: {
    flex: 1,
  },
  rateName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '900',
  },
  rateMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  rateValue: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '900',
  },
  resultSection: {
    gap: Spacing.three,
  },
  resultGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  resultTile: {
    width: '48.7%',
    minHeight: 88,
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    justifyContent: 'space-between',
  },
  resultLabel: {
    fontSize: 15,
    fontWeight: '900',
  },
  compliancePanel: {
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    gap: Spacing.two,
  },
  complianceText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
});
