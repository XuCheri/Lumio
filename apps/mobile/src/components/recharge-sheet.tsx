import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gem } from "lucide-react-native";

import { useGacha } from "@/store/gacha";
import { softCardEdge, useTokens } from "@/theme/tokens";

type Tier = { cny: number; gems: number; bonus: number };

// 档位为占位数值；上线前按定价策略调整（iOS 必须走 Apple IAP）
const TIERS: Tier[] = [
  { cny: 6, gems: 60, bonus: 0 },
  { cny: 30, gems: 300, bonus: 30 },
  { cny: 68, gems: 680, bonus: 88 },
  { cny: 128, gems: 1280, bonus: 188 },
  { cny: 328, gems: 3280, bonus: 520 },
  { cny: 648, gems: 6480, bonus: 1088 },
];

/** 钻石充值面板（底部弹层，mock 支付）。成功后 topUp 并回调 onPaid。 */
export function RechargeSheet({
  visible,
  onClose,
  onPaid,
}: {
  visible: boolean;
  onClose: () => void;
  onPaid?: (gems: number) => void;
}) {
  const t = useTokens();
  const topUp = useGacha((s) => s.topUp);
  const [sel, setSel] = useState(1);
  const tier = TIERS[sel] ?? TIERS[0]!;

  const pay = () => {
    const total = tier.gems + tier.bonus;
    topUp(total, `充值 ¥${tier.cny}`);
    onPaid?.(total);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable
        onPress={onClose}
        style={{
          flex: 1,
          backgroundColor: "rgba(18,46,60,0.34)",
          justifyContent: "flex-end",
        }}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            {
              backgroundColor: t.glassBg,
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              borderWidth: 1.5,
              borderBottomWidth: 0,
              borderColor: "rgba(255,255,255,0.78)",
            },
            softCardEdge(26),
            {
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              borderBottomWidth: 0,
            },
          ]}
        >
          <SafeAreaView edges={["bottom"]}>
            <View
              style={{
                paddingHorizontal: 20,
                paddingTop: 16,
                paddingBottom: 16,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: t.water,
                  alignSelf: "center",
                  marginBottom: 14,
                  opacity: 0.7,
                }}
              />
              <Text
                style={{
                  fontWeight: "800",
                  fontSize: 18,
                  color: t.fg,
                  textAlign: "center",
                }}
              >
                钻石充值
              </Text>

              {/* 档位网格 */}
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 10,
                  marginTop: 16,
                }}
              >
                {TIERS.map((x, i) => {
                  const on = i === sel;
                  return (
                    <Pressable
                      key={x.cny}
                      onPress={() => setSel(i)}
                      style={{
                        width: "31%",
                        flexGrow: 1,
                        borderRadius: 16,
                        borderWidth: on ? 2 : 1,
                        borderColor: on ? t.aqua : t.border,
                        backgroundColor: on ? t.aqua + "18" : t.surfaceMuted,
                        alignItems: "center",
                        paddingVertical: 12,
                        gap: 4,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Gem size={14} color={t.aqua} strokeWidth={2.4} />
                        <Text
                          style={{
                            fontWeight: "900",
                            fontSize: 16,
                            color: t.fg,
                          }}
                        >
                          {x.gems}
                        </Text>
                      </View>
                      {x.bonus > 0 ? (
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "800",
                            color: t.gold,
                          }}
                        >
                          送 {x.bonus}
                        </Text>
                      ) : (
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "700",
                            color: t.fgMuted,
                          }}
                        >
                          基础档
                        </Text>
                      )}
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: on ? t.aqua : t.fgMuted,
                        }}
                      >
                        ¥{x.cny}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: "600",
                  color: t.fgMuted,
                  marginTop: 12,
                  lineHeight: 15,
                }}
              >
                当前为模拟支付（点击即到账）。上线后 iOS 走 App
                内购、安卓走微信/支付宝。
              </Text>

              <Pressable
                onPress={pay}
                style={[
                  {
                    marginTop: 14,
                    height: 52,
                    borderRadius: 18,
                    backgroundColor: t.aqua,
                    alignItems: "center",
                    justifyContent: "center",
                  },
                  softCardEdge(18),
                ]}
              >
                <Text
                  style={{ fontWeight: "800", fontSize: 15, color: "#fff" }}
                >
                  确认支付 ¥{tier.cny} · 得 {tier.gems + tier.bonus} 钻
                </Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
