import { Image } from 'expo-image';
import {
  Bell,
  Bookmark,
  ChevronRight,
  CreditCard,
  Download,
  Heart,
  Palette,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  WalletCards,
  type LucideIcon,
} from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { featuredDrops } from '@/data/lumio';
import { useTheme } from '@/hooks/use-theme';

const quickMenu: { label: string; meta: string; icon: LucideIcon; tone: 'aqua' | 'warm' | 'violet' | 'gold' }[] = [
  { label: '钱包', meta: '¥268', icon: WalletCards, tone: 'gold' },
  { label: '订单', meta: '32 件', icon: ReceiptText, tone: 'warm' },
  { label: '收藏', meta: '48', icon: Heart, tone: 'violet' },
  { label: '下载', meta: '3 个', icon: Download, tone: 'aqua' },
  { label: '关注', meta: '18 位', icon: Palette, tone: 'aqua' },
  { label: '售后', meta: '0 处理中', icon: ShoppingBag, tone: 'warm' },
  { label: '版权', meta: '2 份', icon: ShieldCheck, tone: 'gold' },
  { label: '设置', meta: '偏好', icon: Settings, tone: 'violet' },
];

export default function ProfileScreen() {
  const theme = useTheme();
  const toneColors = {
    aqua: ['rgba(95, 199, 199, 0.16)', theme.accent],
    warm: ['rgba(255, 127, 168, 0.18)', theme.accentWarm],
    violet: ['rgba(167, 139, 250, 0.16)', theme.accentViolet],
    gold: ['rgba(245, 168, 95, 0.18)', theme.accentGold],
  } as const;

  return (
    <LumioScreen hideHeader>
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.brandMark, { color: theme.accent }]}>LUMIO</Text>
          <Text style={[styles.brandName, { color: theme.text }]}>光与水</Text>
        </View>
        <View style={styles.topActions}>
          <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Bell color={theme.text} size={19} strokeWidth={2.2} />
          </Pressable>
          <Pressable style={[styles.iconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Settings color={theme.text} size={19} strokeWidth={2.2} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.profileCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.avatar, { backgroundColor: theme.accentWarm }]}>
          <UserRound color="#FFFFFF" size={30} strokeWidth={2.4} />
        </View>
        <View style={styles.profileCopy}>
          <View style={styles.nameRow}>
            <Text style={[styles.profileName, { color: theme.text }]}>Lumio 用户</Text>
            <Pill tone="aqua">Lv.4</Pill>
          </View>
          <Text style={[styles.profileMeta, { color: theme.textSecondary }]}>已购 32 件 · 关注 18 位画师 · 收藏 48 个灵感</Text>
        </View>
        <ChevronRight color={theme.textSecondary} size={20} strokeWidth={2.3} />
      </View>

      <View style={[styles.walletCard, { backgroundColor: theme.text }]}>
        <View style={styles.walletTop}>
          <Text style={[styles.walletLabel, { color: theme.background }]}>钱包余额</Text>
          <CreditCard color={theme.background} size={19} strokeWidth={2.3} />
        </View>
        <Text style={[styles.walletValue, { color: theme.background }]}>¥268.00</Text>
        <View style={styles.walletActions}>
          <Pressable style={({ pressed }) => [styles.walletPrimaryButton, { backgroundColor: theme.background }, pressed && styles.pressed]}>
            <Text style={[styles.walletPrimaryText, { color: theme.text }]}>充值</Text>
          </Pressable>
          <Pressable style={({ pressed }) => [styles.walletGhostButton, pressed && styles.pressed]}>
            <Text style={[styles.walletGhostText, { color: theme.background }]}>明细</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.quickGrid}>
        {quickMenu.map((item) => {
          const Icon = item.icon;
          const [backgroundColor, color] = toneColors[item.tone];
          return (
            <Pressable key={item.label} style={[styles.quickItem, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={[styles.quickIcon, { backgroundColor }]}>
                <Icon color={color} size={20} strokeWidth={2.25} />
              </View>
              <Text style={[styles.quickLabel, { color: theme.text }]}>{item.label}</Text>
              <Text style={[styles.quickMeta, { color: theme.textSecondary }]} numberOfLines={1}>{item.meta}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="最近收藏" action="全部" />
        <View style={styles.favoriteRail}>
          {featuredDrops.map((drop) => (
            <Pressable key={drop.id} style={styles.favoriteCard}>
              <Image source={drop.image} style={styles.favoriteImage} contentFit="cover" transition={180} />
              <View style={styles.favoriteShade} />
              <Bookmark color="#FFFFFF" size={18} strokeWidth={2.3} style={styles.favoriteIcon} />
              <Text style={styles.favoriteTitle} numberOfLines={1}>{drop.title}</Text>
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
  brandMark: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '900',
    letterSpacing: 0,
  },
  brandName: {
    fontSize: 22,
    lineHeight: 28,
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
  profileCard: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCopy: {
    flex: 1,
    gap: 5,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  profileName: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '900',
  },
  profileMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  walletCard: {
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  walletTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  walletLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    opacity: 0.76,
  },
  walletValue: {
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '900',
  },
  walletActions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  walletPrimaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletPrimaryText: {
    fontSize: 15,
    fontWeight: '900',
  },
  walletGhostButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.medium,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletGhostText: {
    fontSize: 15,
    fontWeight: '900',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  quickItem: {
    width: '23.3%',
    minHeight: 104,
    borderRadius: Radius.medium,
    borderWidth: 1,
    padding: 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '900',
  },
  quickMeta: {
    maxWidth: '100%',
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
  },
  sectionGap: {
    gap: Spacing.three,
  },
  favoriteRail: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  favoriteCard: {
    flex: 1,
    height: 128,
    borderRadius: Radius.medium,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  favoriteImage: {
    ...StyleSheet.absoluteFill,
  },
  favoriteShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  favoriteIcon: {
    position: 'absolute',
    top: 9,
    right: 9,
  },
  favoriteTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '900',
    padding: Spacing.two,
  },
  pressed: {
    opacity: 0.72,
  },
});
