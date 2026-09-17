import type { PropsWithChildren } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import type { LedgerEntryView, OwnOrderSummary } from "@lumio/shared";
import { SceneBackground } from "@/components/scene-bg";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import {
  financeDate,
  historicalAmount,
  orderChannelLabel,
  orderKindLabel,
  orderStatusLabel,
} from "@/lib/finance-state";

export function FinanceButton({
  label,
  onPress,
  disabled = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const t = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={{
        padding: 12,
        borderRadius: 13,
        backgroundColor: t.surfaceMuted,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: t.fg, fontWeight: "700", textAlign: "center" }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function FinanceLayout({
  title,
  children,
}: PropsWithChildren<{ title: string }>) {
  const t = useTokens(),
    router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View
          style={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            height: 54,
            paddingHorizontal: 22,
            flexDirection: "row",
            gap: 14,
            alignItems: "center",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={10}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/profile" as Href)
            }
          >
            <ChevronLeft size={22} color={t.fg} />
          </Pressable>
          <Text
            accessibilityRole="header"
            style={{
              fontWeight: "800",
              fontSize: 20,
              color: t.fg,
              fontFamily: displayFont,
            }}
          >
            {title}
          </Text>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            padding: 22,
            paddingBottom: 44,
            gap: 14,
          }}
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
export function FinanceError({
  error,
  onRetry,
  disabled = false,
  label = "重新加载",
}: {
  error: Error | null;
  onRetry: () => void;
  disabled?: boolean;
  label?: string;
}) {
  const t = useTokens();
  if (!error) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="alert" style={{ color: t.fg }}>
        读取失败：{error.message}
      </Text>
      <FinanceButton label={label} disabled={disabled} onPress={onRetry} />
    </View>
  );
}
export function OrderSummaryCard({
  order,
  detail = false,
}: {
  order: OwnOrderSummary;
  detail?: boolean;
}) {
  const t = useTokens(),
    router = useRouter();
  return (
    <View
      testID={`order-${order.id}`}
      style={{
        ...softCardEdge(16),
        padding: 16,
        gap: 9,
        backgroundColor: t.surfaceMuted,
      }}
    >
      <Text style={{ color: t.fg, fontSize: 16, fontWeight: "800" }}>
        {orderKindLabel(order.kind)} · {order.skuId}
      </Text>
      <Text style={{ color: t.fg, fontSize: 18, fontWeight: "800" }}>
        {historicalAmount(order.amountCny)}
      </Text>
      <Text style={{ color: t.fg }}>{orderStatusLabel[order.status]}</Text>
      <Text style={{ color: t.fgMuted }}>
        {orderChannelLabel(order.channel)}
      </Text>
      <Text style={{ color: t.fgMuted }}>
        创建于 {financeDate(order.createdAt)}
      </Text>
      {detail ? (
        <>
          <Text style={{ color: t.fgMuted }}>订单号：{order.id}</Text>
          <Text style={{ color: t.fgMuted }}>
            {order.paidAt
              ? `支付于 ${financeDate(order.paidAt)}`
              : "支付时间未记录"}
          </Text>
        </>
      ) : (
        <FinanceButton
          label="查看详情"
          accessibilityLabel={`查看订单：${order.id}`}
          onPress={() =>
            router.push(
              `/order-detail?id=${encodeURIComponent(order.id)}` as Href,
            )
          }
        />
      )}
    </View>
  );
}
export function FinanceLedgerRows({
  items,
  showOrder = true,
}: {
  items: Omit<LedgerEntryView, "kind">[];
  showOrder?: boolean;
}) {
  const t = useTokens(),
    router = useRouter();
  return (
    <View style={{ gap: 8 }}>
      {items.map((entry) => (
        <View
          key={entry.id}
          testID={`ledger-${entry.id}`}
          style={{
            ...softCardEdge(15),
            padding: 14,
            gap: 6,
            backgroundColor: t.surfaceMuted,
          }}
        >
          <Text style={{ color: t.fg, fontWeight: "800" }}>{entry.title}</Text>
          <Text style={{ color: t.fgMuted }}>
            {financeDate(entry.createdAt)}
          </Text>
          <Text style={{ color: t.fg }}>
            {entry.diamonds > 0 ? "+" : ""}
            {entry.diamonds} 钻石 · {entry.tickets > 0 ? "+" : ""}
            {entry.tickets} 扭蛋券
          </Text>
          <Text style={{ color: t.fgMuted }}>
            {entry.balanceDiamonds !== null && entry.balanceTickets !== null
              ? `本笔后余额：钻石 ${entry.balanceDiamonds} · 扭蛋券 ${entry.balanceTickets}`
              : "本笔后余额未记录"}
          </Text>
          {entry.orderId && showOrder ? (
            <FinanceButton
              label="查看关联订单"
              accessibilityLabel={`查看流水订单：${entry.id}`}
              onPress={() =>
                router.push(
                  `/order-detail?id=${encodeURIComponent(entry.orderId!)}` as Href,
                )
              }
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}
