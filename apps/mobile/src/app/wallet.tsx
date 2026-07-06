import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, Gem, Ticket } from "lucide-react-native";

import { RechargeSheet } from "@/components/recharge-sheet";
import { useGacha, type LedgerEntry } from "@/store/gacha";
import { shadow, useTokens } from "@/theme/tokens";

const KIND_ICON: Record<LedgerEntry["kind"], string> = { topup: "💎", draw: "🎰", box: "📦", member: "👑" };

/** 钱包明细：钻石/扭蛋券余额 + 收支流水（mock 内存态）。 */
export default function WalletScreen() {
  const t = useTokens();
  const router = useRouter();
  const wallet = useGacha((s) => s.wallet);
  const ledger = useGacha((s) => s.ledger);
  const [recharge, setRecharge] = useState(false);

  return (
    <View className="flex-1 bg-bg">
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ height: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 10 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))} hitSlop={8}>
            <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text style={{ fontWeight: "900", fontSize: 18, color: t.fg }}>钱包明细</Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          {/* 余额卡 */}
          <View style={[{ borderRadius: 20, backgroundColor: t.fg, padding: 18, flexDirection: "row", alignItems: "center" }, shadow(t, "md")]}>
            <View style={{ flex: 1, flexDirection: "row", gap: 22 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Gem color={t.bg} size={18} strokeWidth={2.3} />
                <Text style={{ fontSize: 24, fontWeight: "900", color: t.bg }}>{wallet.diamonds}</Text>
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.bg, opacity: 0.7 }}>钻石</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ticket color={t.bg} size={18} strokeWidth={2.3} />
                <Text style={{ fontSize: 24, fontWeight: "900", color: t.bg }}>{wallet.gachaTickets}</Text>
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.bg, opacity: 0.7 }}>扭蛋券</Text>
              </View>
            </View>
            <Pressable onPress={() => setRecharge(true)} style={{ height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontWeight: "900", fontSize: 13, color: t.fg }}>充值</Text>
            </Pressable>
          </View>

          <Text style={{ fontSize: 11, fontWeight: "600", color: t.fgMuted, marginTop: 10 }}>
            持有扭蛋券时，钻石奖池抽卡会自动用券抵扣（1 券 = 1 抽）。
          </Text>

          {/* 流水 */}
          <Text style={{ fontWeight: "900", fontSize: 16, color: t.fg, marginTop: 20, marginBottom: 10 }}>收支明细</Text>
          {ledger.length === 0 ? (
            <View style={{ padding: 44, alignItems: "center" }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>暂无明细，抽一发或充值后这里会有记录～</Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {ledger.map((e) => (
                <View key={e.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.surface, borderRadius: 16, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14, paddingVertical: 12 }}>
                  <Text style={{ fontSize: 20 }}>{KIND_ICON[e.kind]}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontWeight: "800", fontSize: 13.5, color: t.fg }} numberOfLines={1}>{e.title}</Text>
                    <Text style={{ fontSize: 11, fontWeight: "600", color: t.fgMuted, marginTop: 2 }}>{e.time}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    {e.diamonds !== 0 ? (
                      <Text style={{ fontWeight: "900", fontSize: 15, color: e.diamonds > 0 ? t.positive : t.fg }}>
                        {e.diamonds > 0 ? "+" : ""}{e.diamonds} 💎
                      </Text>
                    ) : null}
                    {e.tickets !== 0 ? (
                      <Text style={{ fontWeight: "800", fontSize: 12, color: e.tickets > 0 ? t.positive : t.fgMuted }}>
                        {e.tickets > 0 ? "+" : ""}{e.tickets} 券
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
      <RechargeSheet visible={recharge} onClose={() => setRecharge(false)} />
    </View>
  );
}
