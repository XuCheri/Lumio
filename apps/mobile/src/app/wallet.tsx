import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, ReceiptText } from "lucide-react-native";

import { RechargeSheet } from "@/components/recharge-sheet";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { useGacha, type LedgerEntry } from "@/store/gacha";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

const KIND_ICON: Record<LedgerEntry["kind"], string> = {
  topup: "💎",
  draw: "🎰",
  box: "📦",
  member: "👑",
};

/** 钱包明细：钻石/扭蛋券余额 + 收支流水（mock 内存态）。 */
export default function WalletScreen() {
  const t = useTokens();
  const router = useRouter();
  const wallet = useGacha((s) => s.wallet);
  const ledger = useGacha((s) => s.ledger);
  const [recharge, setRecharge] = useState(false);

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View
          style={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            height: 54,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 22,
          }}
        >
          <Pressable
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/profile")
            }
            hitSlop={10}
            style={{
              position: "absolute",
              left: 22,
              width: 38,
              height: 38,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronLeft size={22} color={t.fg} strokeWidth={2.2} />
          </Pressable>
          <Text
            style={{
              fontWeight: "800",
              fontSize: 18,
              fontFamily: displayFont,
              color: t.fg,
            }}
          >
            钱包
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            paddingHorizontal: 22,
            paddingTop: 8,
            paddingBottom: 44,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              {
                height: 248,
                overflow: "hidden",
                backgroundColor: "rgba(255,255,255,0.16)",
              },
              softCardEdge(24),
            ]}
          >
            <Image
              source={require("../../assets/gacha/pool-tidelight.jpg")}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              transition={180}
            />
            <LinearGradient
              colors={[
                "rgba(7,17,22,0.10)",
                "rgba(7,17,22,0.18)",
                "rgba(7,17,22,0.88)",
              ]}
              locations={[0, 0.46, 1]}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
                padding: 20,
                justifyContent: "space-between",
              }}
            >
              <WhiteEdgeWash radius={24} />
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  style={{
                    color: "rgba(255,255,255,0.78)",
                    fontSize: 9.5,
                    fontWeight: "800",
                    letterSpacing: 2,
                  }}
                >
                  AVAILABLE BALANCE
                </Text>
                <Pressable
                  onPress={() => setRecharge(true)}
                  style={({ pressed }) => ({
                    height: 38,
                    paddingHorizontal: 18,
                    borderRadius: 14,
                    backgroundColor: "rgba(7,17,22,0.82)",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: pressed ? 0.72 : 1,
                  })}
                >
                  <Text
                    style={{ fontWeight: "900", fontSize: 13, color: "#fff" }}
                  >
                    充值
                  </Text>
                </Pressable>
              </View>

              <View>
                <Text
                  style={{
                    color: "#fff",
                    fontSize: 24,
                    fontWeight: "900",
                    fontFamily: displayFont,
                    marginBottom: 13,
                    textShadowColor: "rgba(0,0,0,0.26)",
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 7,
                  }}
                >
                  可用余额
                </Text>
                <View style={{ flexDirection: "row", gap: 34 }}>
                  <View>
                    <Text
                      style={{ color: "#fff", fontSize: 27, fontWeight: "900" }}
                    >
                      {wallet.diamonds}
                    </Text>
                    <Text
                      style={{
                        color: "rgba(255,255,255,0.72)",
                        fontSize: 10.5,
                        fontWeight: "700",
                        marginTop: 2,
                      }}
                    >
                      钻石 DIAMONDS
                    </Text>
                  </View>
                  <View>
                    <Text
                      style={{ color: "#fff", fontSize: 27, fontWeight: "900" }}
                    >
                      {wallet.gachaTickets}
                    </Text>
                    <Text
                      style={{
                        color: "rgba(255,255,255,0.72)",
                        fontSize: 10.5,
                        fontWeight: "700",
                        marginTop: 2,
                      }}
                    >
                      扭蛋券 TICKETS
                    </Text>
                  </View>
                </View>
              </View>
            </LinearGradient>
          </View>

          <Text
            style={{
              fontSize: 10.5,
              fontWeight: "600",
              color: t.fgMuted,
              marginTop: 10,
              paddingHorizontal: 4,
              lineHeight: 17,
            }}
          >
            持有扭蛋券时会自动抵扣钻石奖池抽卡费用（1 券 = 1 抽）。
          </Text>

          <View
            style={[
              {
                marginTop: 22,
                backgroundColor: "rgba(255,255,255,0.28)",
                padding: ledger.length === 0 ? 0 : 12,
                overflow: "hidden",
              },
              softCardEdge(22),
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: ledger.length === 0 ? 18 : 5,
                paddingTop: ledger.length === 0 ? 18 : 4,
                paddingBottom: 11,
              }}
            >
              <Text
                style={{
                  color: t.fg,
                  fontSize: 13,
                  fontWeight: "900",
                  fontFamily: displayFont,
                  letterSpacing: 0.4,
                }}
              >
                收支明细
              </Text>
              <Text
                style={{
                  color: t.fgMuted,
                  fontSize: 9.5,
                  fontWeight: "800",
                  letterSpacing: 1.3,
                }}
              >
                {ledger.length} RECORDS
              </Text>
            </View>

            {ledger.length === 0 ? (
              <View
                style={{ padding: 38, paddingTop: 24, alignItems: "center" }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: "rgba(255,255,255,0.36)",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 11,
                  }}
                >
                  <ReceiptText size={19} color={t.aqua} strokeWidth={2} />
                </View>
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "700",
                    color: t.fgMuted,
                    textAlign: "center",
                  }}
                >
                  暂无明细，抽一发或充值后这里会有记录～
                </Text>
              </View>
            ) : (
              <View style={{ gap: 7 }}>
                {ledger.map((entry) => (
                  <View
                    key={entry.id}
                    style={[
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 11,
                        backgroundColor: "rgba(255,255,255,0.34)",
                        paddingHorizontal: 13,
                        paddingVertical: 12,
                      },
                      softCardEdge(15),
                    ]}
                  >
                    <Text style={{ fontSize: 19 }}>
                      {KIND_ICON[entry.kind]}
                    </Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontWeight: "900",
                          fontSize: 13.5,
                          color: t.fg,
                        }}
                        numberOfLines={1}
                      >
                        {entry.title}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10.5,
                          fontWeight: "600",
                          color: t.fgMuted,
                          marginTop: 3,
                        }}
                      >
                        {entry.time}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      {entry.diamonds !== 0 ? (
                        <Text
                          style={{
                            fontWeight: "900",
                            fontSize: 14,
                            color: entry.diamonds > 0 ? t.positive : t.fg,
                          }}
                        >
                          {entry.diamonds > 0 ? "+" : ""}
                          {entry.diamonds} 💎
                        </Text>
                      ) : null}
                      {entry.tickets !== 0 ? (
                        <Text
                          style={{
                            fontWeight: "800",
                            fontSize: 11.5,
                            color: entry.tickets > 0 ? t.positive : t.fgMuted,
                          }}
                        >
                          {entry.tickets > 0 ? "+" : ""}
                          {entry.tickets} 券
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
      <RechargeSheet visible={recharge} onClose={() => setRecharge(false)} />
    </View>
  );
}
