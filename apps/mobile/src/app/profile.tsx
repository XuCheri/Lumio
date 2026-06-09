import { BellRing, ChevronRight, CircleHelp, CreditCard, LockKeyhole, Settings, ShieldCheck, UserRound } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LumioScreen, Pill, SectionHeader } from '@/components/lumio-ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const menu = [
  { label: '订单与售后', icon: CreditCard },
  { label: '隐私权限', icon: LockKeyhole },
  { label: '版权投诉', icon: ShieldCheck },
  { label: '通知设置', icon: BellRing },
  { label: '帮助中心', icon: CircleHelp },
  { label: '系统设置', icon: Settings },
];

export default function ProfileScreen() {
  const theme = useTheme();

  return (
    <LumioScreen eyebrow="Account" title="我的" subtitle="钱包、订单、权益和隐私控制集中在这里。">
      <View style={[styles.profileCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.avatar}>
          <UserRound color="#FFF9F0" size={28} strokeWidth={2.4} />
        </View>
        <View style={styles.profileCopy}>
          <Text style={[styles.profileName, { color: theme.text }]}>Lumio 用户</Text>
          <Text style={[styles.profileMeta, { color: theme.textSecondary }]}>买家等级 4 · 已购 32 件 · 已关注 18 位画师</Text>
        </View>
      </View>

      <View style={[styles.walletCard, { backgroundColor: theme.text }]}>
        <Text style={[styles.walletLabel, { color: theme.background }]}>钱包余额</Text>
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

      <View style={styles.badgeRow}>
        <Pill tone="positive">少权限模式</Pill>
        <Pill tone="aqua">下载保护</Pill>
        <Pill tone="gold">概率记录</Pill>
      </View>

      <View style={styles.sectionGap}>
        <SectionHeader title="账户服务" />
        {menu.map((item) => {
          const Icon = item.icon;
          return (
            <Pressable key={item.label} style={[styles.menuRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Icon color={theme.text} size={19} strokeWidth={2.3} />
              <Text style={[styles.menuLabel, { color: theme.text }]}>{item.label}</Text>
              <ChevronRight color={theme.textSecondary} size={18} strokeWidth={2.3} />
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.privacyPanel, { backgroundColor: theme.surfaceMuted }]}>
        <Text style={[styles.privacyTitle, { color: theme.text }]}>默认不索取高敏权限</Text>
        <Text style={[styles.privacyMeta, { color: theme.textSecondary }]}>
          v1.0 买家端不需要位置、电话状态、读取日志或查询全部应用。保存图片时才请求相册权限。
        </Text>
      </View>
    </LumioScreen>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: Radius.medium,
    backgroundColor: '#D9543F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCopy: {
    flex: 1,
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
    minHeight: 46,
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
    minHeight: 46,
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
  pressed: {
    opacity: 0.72,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  sectionGap: {
    gap: Spacing.three,
  },
  menuRow: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  menuLabel: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  privacyPanel: {
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  privacyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '900',
  },
  privacyMeta: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
});
