import { useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gem } from "lucide-react-native";

import { useRouter } from "expo-router";
import { useAccountAccess } from "@/hooks/use-account";
import { usePurchases } from "@/hooks/use-purchases";
import { AlipayNotice } from "./alipay-notice";
import { USE_REAL_API } from "@/lib/http";
import { useGacha } from "@/store/gacha";
import { softCardEdge, useTokens } from "@/theme/tokens";

type Tier = { cny: number; gems: number; bonus: number; skuId: string };

// 档位为占位数值；上线前按定价策略调整。iOS productId 见 commerce catalog。
const TIERS: Tier[] = [
  { cny: 6, gems: 60, bonus: 0, skuId: "diamonds_6" },
  { cny: 30, gems: 300, bonus: 30, skuId: "diamonds_30" },
  { cny: 68, gems: 680, bonus: 88, skuId: "diamonds_68" },
  { cny: 128, gems: 1280, bonus: 188, skuId: "diamonds_128" },
  { cny: 328, gems: 3280, bonus: 520, skuId: "diamonds_328" },
  { cny: 648, gems: 6480, bonus: 1088, skuId: "diamonds_648" },
];

/** 真实支付在服务端确认到账后更新钱包；商店未就绪时不创建订单。 */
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
  const account = useAccountAccess();
  const router = useRouter();
  const purchase = usePurchases();
  const [sel, setSel] = useState(1);
  const loading = USE_REAL_API && (purchase.busy || purchase.syncing);
  const [error, setError] = useState("");
  const tier = TIERS[sel] ?? TIERS[0]!;
  const total = tier.gems + tier.bonus;
  const product = purchase.products[tier.skuId];
  const paymentDisabled =
    loading ||
    (USE_REAL_API &&
      account.enabled &&
      (!purchase.supported || !product || purchase.requiresSync));
  const message = error || (USE_REAL_API ? purchase.message : "");

  const pay = async () => {
    if (loading) return;
    setError("");
    if (!USE_REAL_API) {
      topUp(total, `充值 ¥${tier.cny}`);
      onPaid?.(total);
      onClose();
      return;
    }
    if (!account.enabled) {
      onClose();
      router.push("/login");
      return;
    }
    if (!purchase.supported) {
      setError("当前设备暂未开放充值，开放后可在这里购买。");
      return;
    }
    await purchase.buy(tier.skuId);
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
              backgroundColor: t.bg,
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
                        {USE_REAL_API
                          ? (purchase.products[x.skuId]?.displayPrice ??
                            "暂不可购买")
                          : `¥${x.cny}`}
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
                {USE_REAL_API
                  ? purchase.supported
                    ? `${Platform.OS === "android" ? "支付方式：支付宝。" : ""}付款确认后自动到账；如遇中断，请同步购买记录，勿重复付款。`
                    : "当前设备暂未开放充值，开放后可在这里购买。"
                  : "当前为模拟支付（点击即到账）。上线后 iOS 走 App 内购、安卓走微信/支付宝。"}
              </Text>
              {USE_REAL_API && purchase.supported ? <AlipayNotice /> : null}
              {message ? (
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: t.danger,
                    marginTop: 8,
                  }}
                >
                  {message}
                </Text>
              ) : null}

              <Pressable
                onPress={() => void pay()}
                accessibilityRole="button"
                disabled={paymentDisabled}
                style={[
                  {
                    marginTop: 14,
                    height: 52,
                    borderRadius: 18,
                    backgroundColor: t.aqua,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: paymentDisabled ? 0.6 : 1,
                  },
                  softCardEdge(18),
                ]}
              >
                <Text
                  style={{ fontWeight: "800", fontSize: 15, color: "#fff" }}
                >
                  {loading
                    ? "正在处理…"
                    : USE_REAL_API && !account.enabled
                      ? "登录后充值"
                      : USE_REAL_API
                        ? product
                          ? `确认支付 ${product.displayPrice} · 得 ${total} 钻`
                          : "充值暂未开放"
                        : `确认支付 ¥${tier.cny} · 得 ${total} 钻`}
                </Text>
              </Pressable>
              {USE_REAL_API && account.enabled && purchase.supported ? (
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-around",
                    marginTop: 12,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    disabled={loading}
                    onPress={() => void purchase.reload()}
                  >
                    <Text style={{ color: t.aqua }}>重新读取商品</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={loading}
                    onPress={() => void purchase.recover()}
                  >
                    <Text style={{ color: t.aqua }}>同步购买记录</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
