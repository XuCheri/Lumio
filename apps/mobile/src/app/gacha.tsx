import { Image } from 'expo-image';
import { Bell, ChevronRight, Clock, Heart, Search, Sparkles, Store, Ticket } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { gachaMerchants } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

export default function GachaScreen() {
  const theme = useTheme();

  return (
    <LumioScreen hideHeader>
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.kicker, { color: theme.accentWarm }]}>SHOP POOLS</Text>
          <Text style={[styles.pageName, { color: theme.text }]}>星愿盒子</Text>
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

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topicTabs}>
        {['推荐商家', '今日上新', '即将结束', '隐藏款', '低价抽'].map((item, index) => (
          <Pressable
            key={item}
            style={[
              styles.topicTab,
              {
                backgroundColor: index === 0 ? theme.accentWarm : theme.surface,
                borderColor: index === 0 ? theme.accentWarm : theme.border,
              },
            ]}>
            <Text style={[styles.topicTabText, { color: index === 0 ? '#FFFFFF' : theme.textSecondary }]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={[styles.featuredPanel, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
        <View style={styles.featuredCopy}>
          <Pill tone="warm">本周人气</Pill>
          <Text style={[styles.featuredTitle, { color: theme.text }]}>三家新馆开池</Text>
          <Text style={[styles.featuredMeta, { color: theme.textSecondary }]}>头像、壁纸、Live2D 都有新隐藏款</Text>
        </View>
        <View style={styles.bubbleStack}>
          {gachaMerchants.slice(0, 3).map((merchant, index) => (
            <Image
              key={merchant.id}
              source={merchant.preview[index]}
              style={[styles.bubbleImage, { left: index * 24, borderColor: theme.surface }]}
              contentFit="cover"
              transition={180}
            />
          ))}
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="商家奖池" action="筛选" />
        {gachaMerchants.map((merchant, index) => (
          <Pressable key={merchant.id} style={[styles.poolCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.coverWrap}>
              <Image source={merchant.image} style={styles.poolCover} contentFit="cover" transition={180} />
              <View style={styles.coverMask} />
              <View style={[styles.statusPill, { backgroundColor: index === 2 ? theme.accentGold : theme.accentWarm }]}>
                <Text style={styles.statusText}>{merchant.status}</Text>
              </View>
            </View>
            <View style={styles.poolBody}>
              <View style={styles.shopRow}>
                <View style={[styles.shopMark, { backgroundColor: index === 1 ? theme.accent : theme.accentViolet }]}>
                  <Store color="#FFFFFF" size={16} strokeWidth={2.3} />
                </View>
                <View style={styles.shopCopy}>
                  <Text style={[styles.shopName, { color: theme.text }]} numberOfLines={1}>{merchant.shop}</Text>
                  <Text style={[styles.shopOwner, { color: theme.textSecondary }]} numberOfLines={1}>{merchant.owner}</Text>
                </View>
                <ChevronRight color={theme.textSecondary} size={18} strokeWidth={2.2} />
              </View>

              <Text style={[styles.poolTitle, { color: theme.text }]} numberOfLines={1}>{merchant.pool}</Text>
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <Ticket color={theme.accentWarm} size={15} strokeWidth={2.4} />
                  <Text style={[styles.metaText, { color: theme.text }]}>{merchant.price}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Clock color={theme.accent} size={15} strokeWidth={2.4} />
                  <Text style={[styles.metaText, { color: theme.textSecondary }]}>{merchant.remain}</Text>
                </View>
              </View>

              <View style={styles.previewRow}>
                {merchant.preview.map((image, previewIndex) => (
                  <Image key={`${merchant.id}-${previewIndex}`} source={image} style={styles.previewImage} contentFit="cover" transition={180} />
                ))}
                <View style={[styles.likeBox, { backgroundColor: theme.backgroundElement }]}>
                  <Heart color={theme.accentWarm} size={14} strokeWidth={2.4} />
                  <Text style={[styles.likeText, { color: theme.textSecondary }]}>{merchant.favoriteCount}</Text>
                </View>
              </View>

              <View style={styles.tagRow}>
                {merchant.tones.map((tone) => (
                  <Pill key={tone}>{tone}</Pill>
                ))}
                <Pill tone="gold">概率公开</Pill>
              </View>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="刚刚出货" action="更多" />
        <View style={styles.feedGrid}>
          {[
            ['夜蝶隐藏款', '夜蝶社 · 2 分钟前'],
            ['薄荷头像套装', '薄荷小径 · 8 分钟前'],
          ].map(([name, meta]) => (
            <Pressable key={name} style={[styles.feedCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Sparkles color={theme.accentViolet} size={19} strokeWidth={2.3} />
              <Text style={[styles.feedName, { color: theme.text }]} numberOfLines={1}>{name}</Text>
              <Text style={[styles.feedMeta, { color: theme.textSecondary }]} numberOfLines={1}>{meta}</Text>
            </Pressable>
          ))}
        </View>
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
  topicTabs: {
    gap: Spacing.two,
    paddingRight: Spacing.three,
  },
  topicTab: {
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  topicTabText: {
    fontSize: 13,
    fontWeight: '900',
  },
  featuredPanel: {
    minHeight: 122,
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  featuredCopy: {
    flex: 1,
    gap: Spacing.two,
  },
  featuredTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '900',
  },
  featuredMeta: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  bubbleStack: {
    width: 110,
    height: 70,
  },
  bubbleImage: {
    position: 'absolute',
    top: 6,
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
  },
  sectionGap: {
    gap: Spacing.three,
  },
  poolCard: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  coverWrap: {
    height: 146,
    overflow: 'hidden',
  },
  poolCover: {
    width: '100%',
    height: '100%',
  },
  coverMask: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(43, 36, 48, 0.10)',
  },
  statusPill: {
    position: 'absolute',
    left: 12,
    top: 12,
    minHeight: 28,
    borderRadius: 14,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  poolBody: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  shopMark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopCopy: {
    flex: 1,
  },
  shopName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  shopOwner: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
  },
  poolTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '900',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewImage: {
    width: 42,
    height: 42,
    borderRadius: Radius.medium,
  },
  likeBox: {
    minHeight: 42,
    borderRadius: Radius.medium,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  likeText: {
    fontSize: 11,
    fontWeight: '900',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  feedGrid: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  feedCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: 6,
  },
  feedName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  feedMeta: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
  },
});
