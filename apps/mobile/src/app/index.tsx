import { Image } from 'expo-image';
import {
  Bell,
  Bookmark,
  Brush,
  CloudDownload,
  Droplet,
  FileArchive,
  FileCheck2,
  Headphones,
  ImageIcon,
  LockKeyhole,
  ScanLine,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserRound,
} from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, PrimaryButton, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { categories, featuredDrops, gachaPool, heroArtwork } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function DiscoverScreen() {
  const theme = useTheme();
  const categoryIcons = {
    头像: UserRound,
    壁纸: ImageIcon,
    插画: Brush,
    水印: Droplet,
    PSD: FileArchive,
    Live2D: Sparkles,
  };

  return (
    <LumioScreen
      title="光与水"
      subtitle="L U M I O"
      right={
        <View style={styles.headerActions}>
          <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Bell color={theme.text} size={19} strokeWidth={2.1} />
          </Pressable>
          <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <ScanLine color={theme.text} size={19} strokeWidth={2.1} />
          </Pressable>
        </View>
      }>
      <View style={[styles.searchBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Search color={theme.textSecondary} size={22} strokeWidth={2.1} />
        <Text style={[styles.searchText, { color: theme.textSecondary }]}>搜索作品、画师、系列</Text>
        <Sparkles color={theme.accent} size={22} strokeWidth={2.1} />
      </View>

      <View style={styles.hero}>
        <Image source={heroArtwork.image} style={styles.heroImage} contentFit="cover" transition={180} />
      </View>

      <View style={styles.categoryGrid}>
        {categories.map((category) => {
          const Icon = categoryIcons[category.label as keyof typeof categoryIcons];
          return (
            <Pressable key={category.label} style={styles.categoryItem}>
              <View style={[styles.categoryCircle, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Icon color={theme.accent} size={24} strokeWidth={1.9} />
              </View>
              <Text style={[styles.categoryLabel, { color: theme.text }]}>{category.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.gachaPreview, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.gachaTop}>
          <View style={styles.gachaCopy}>
            <View style={styles.gachaHeader}>
              <Text style={[styles.gachaTitle, { color: theme.text }]}>{gachaPool.title}</Text>
              <Pill tone="gold">概率公开</Pill>
            </View>
            <Text style={[styles.gachaMeta, { color: theme.textSecondary }]}>每抽必得高品质作品 · {gachaPool.endTime}</Text>
            <View style={styles.gachaThumbs}>
              {featuredDrops.map((drop) => (
                <Image key={drop.id} source={drop.image} style={styles.gachaThumb} contentFit="cover" transition={180} />
              ))}
              <View style={[styles.moreThumb, { backgroundColor: theme.backgroundElement }]}>
                <Text style={[styles.moreThumbText, { color: theme.textSecondary }]}>...</Text>
              </View>
            </View>
            <View style={styles.drawButtons}>
              <Pressable style={[styles.drawPrimary, { backgroundColor: theme.accent }]}>
                <Text style={styles.drawPrimaryText}>抽一次  x1</Text>
              </Pressable>
              <Pressable style={[styles.drawSecondary, { backgroundColor: '#EFE5D5', borderColor: theme.border }]}>
                <Text style={[styles.drawSecondaryText, { color: theme.accentGold }]}>抽十次  x10</Text>
              </Pressable>
            </View>
          </View>
          <Image source={gachaPool.cover} style={styles.gachaCrystal} contentFit="contain" transition={180} />
        </View>
        <View style={[styles.collectionArea, { borderTopColor: theme.border }]}>
          <View style={styles.collectionCopy}>
            <Text style={[styles.collectionTitle, { color: theme.text }]}>收集进度</Text>
            <Text style={[styles.collectionMeta, { color: theme.textSecondary }]}>已收集 <Text style={{ color: theme.accent, fontWeight: '900' }}>23</Text>/60</Text>
          </View>
          <View style={styles.collectionProgress}>
            <View style={[styles.progressTrack, { backgroundColor: theme.backgroundElement }]}>
              <View style={[styles.progressFill, { backgroundColor: theme.accent }]} />
            </View>
            <View style={styles.milestoneRow}>
              {['20', '40', '60'].map((point, index) => (
                <View key={point} style={styles.milestone}>
                  <View style={[styles.milestoneBox, { backgroundColor: index === 0 ? theme.text : theme.surface, borderColor: theme.border }]}>
                    {index === 0 ? <ShieldCheck color={theme.surface} size={16} strokeWidth={2.2} /> : null}
                  </View>
                  <Text style={[styles.milestoneText, { color: theme.textSecondary }]}>{point}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="为你推荐 · 直购精选" action="更多" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.artworkRail}>
          {featuredDrops.map((drop) => (
            <Pressable key={drop.id} style={styles.artCard}>
              <Image source={drop.image} style={styles.artImage} contentFit="cover" transition={180} />
              <View style={styles.artScrim} />
              <Pressable style={[styles.favoriteButton, { borderColor: 'rgba(255,255,255,0.72)' }]}>
                <Bookmark color="#FFF9F0" size={18} strokeWidth={2.3} />
              </Pressable>
              <View style={styles.artTextOverlay}>
                <Pill>{drop.meta.split(' · ')[0]}</Pill>
                <Text style={styles.artTitle} numberOfLines={1}>
                  {drop.title}
                </Text>
                <Text style={styles.artMeta} numberOfLines={1}>
                  by {drop.creator}
                </Text>
                <View style={styles.priceRow}>
                  <Text style={styles.artPrice}>{drop.price}</Text>
                  <View style={styles.cartButton}>
                    <ShoppingBag color={theme.text} size={18} strokeWidth={2.2} />
                  </View>
                </View>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={[styles.trustStrip, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {[
          { icon: FileCheck2, title: '正版原创', body: '签约画师保护' },
          { icon: CloudDownload, title: '高清交付', body: '原图无损下载' },
          { icon: LockKeyhole, title: '授权可查', body: '链上存证证明' },
          { icon: Headphones, title: '安心售后', body: '7×12h 服务' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <View key={item.title} style={styles.trustItem}>
              <Icon color={theme.text} size={22} strokeWidth={1.9} />
              <Text style={[styles.trustTitle, { color: theme.text }]}>{item.title}</Text>
              <Text style={[styles.trustBody, { color: theme.textSecondary }]}>{item.body}</Text>
            </View>
          );
        })}
      </View>

      <PrimaryButton icon={<Sparkles color={theme.background} size={18} strokeWidth={2.4} />}>
        进入全部奖池
      </PrimaryButton>
    </LumioScreen>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  searchText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  hero: {
    height: 156,
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  heroImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  categoryGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 5,
  },
  categoryItem: {
    width: 52,
    alignItems: 'center',
    gap: 5,
  },
  categoryCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
  },
  sectionGap: {
    gap: Spacing.three,
  },
  artworkRail: {
    gap: Spacing.two,
    paddingRight: Spacing.three,
  },
  artCard: {
    width: 158,
    height: 214,
    borderRadius: Radius.medium,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  artImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  artScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  favoriteButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.16)',
  },
  artTextOverlay: {
    padding: Spacing.two,
    gap: 5,
  },
  artTitle: {
    color: '#FFF9F0',
    fontSize: 16,
    fontWeight: '900',
  },
  artMeta: {
    color: 'rgba(255,249,240,0.82)',
    fontSize: 12,
    fontWeight: '700',
  },
  priceRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  artPrice: {
    color: '#F0B04F',
    fontSize: 17,
    fontWeight: '900',
  },
  cartButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.medium,
    backgroundColor: '#FFF9F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gachaPreview: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  gachaTop: {
    minHeight: 150,
    padding: 12,
    flexDirection: 'row',
  },
  gachaCopy: {
    flex: 1,
    gap: Spacing.two,
    zIndex: 1,
  },
  gachaHeader: {
    gap: 6,
  },
  gachaTitle: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '900',
  },
  gachaMeta: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },
  gachaThumbs: {
    flexDirection: 'row',
    gap: 6,
    marginTop: Spacing.one,
  },
  gachaThumb: {
    width: 32,
    height: 32,
    borderRadius: Radius.medium,
  },
  moreThumb: {
    width: 32,
    height: 32,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreThumbText: {
    fontSize: 17,
    fontWeight: '900',
  },
  drawButtons: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: 4,
  },
  drawPrimary: {
    minHeight: 38,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
  },
  drawPrimaryText: {
    color: '#FFF9F0',
    fontSize: 13,
    fontWeight: '900',
  },
  drawSecondary: {
    minHeight: 38,
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
  },
  drawSecondaryText: {
    fontSize: 13,
    fontWeight: '900',
  },
  gachaCrystal: {
    position: 'absolute',
    right: -20,
    bottom: 0,
    width: 150,
    height: 126,
  },
  collectionArea: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    gap: Spacing.two,
  },
  collectionCopy: {
    width: 88,
    gap: 4,
  },
  collectionTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  collectionMeta: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },
  collectionProgress: {
    flex: 1,
    gap: Spacing.two,
  },
  progressTrack: {
    height: 7,
    borderRadius: 7,
    overflow: 'hidden',
  },
  progressFill: {
    width: '38%',
    height: '100%',
  },
  milestoneRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  milestone: {
    alignItems: 'center',
    gap: 3,
  },
  milestoneBox: {
    width: 26,
    height: 26,
    borderRadius: Radius.medium,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  milestoneText: {
    fontSize: 12,
    fontWeight: '700',
  },
  trustStrip: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    paddingVertical: Spacing.three,
    flexDirection: 'row',
  },
  trustItem: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
  },
  trustTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '900',
  },
  trustBody: {
    textAlign: 'center',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
});
