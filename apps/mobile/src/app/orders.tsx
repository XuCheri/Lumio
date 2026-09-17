import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { OwnOrderQuery } from "@lumio/shared";
import { AccountRequired } from "@/components/account-required";
import {
  FinanceButton,
  FinanceError,
  FinanceLayout,
  OrderSummaryCard,
} from "@/components/finance/ui";
import { useFinanceAccount, useOwnOrders } from "@/hooks/use-finance";
import { USE_REAL_API } from "@/lib/http";
import { collectedFinanceItems, orderStatusLabel } from "@/lib/finance-state";
import { useTokens } from "@/theme/tokens";

export default function OrdersScreen() {
  const account = useFinanceAccount();
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="我的订单">
        <Text>演示模式不提供真实订单记录。</Text>
      </FinanceLayout>
    );
  return (
    <AccountRequired returnTo="/orders">
      <Orders key={`${account.userId}:${account.epoch}`} />
    </AccountRequired>
  );
}
function Orders() {
  const t = useTokens();
  const [status, setStatus] = useState<OwnOrderQuery["status"]>();
  const query = useOwnOrders(status),
    rows = collectedFinanceItems(query.data?.pages);
  const statuses = [
    undefined,
    ...(Object.keys(orderStatusLabel) as NonNullable<
      OwnOrderQuery["status"]
    >[]),
  ];
  const nextError = query.isFetchNextPageError;
  return (
    <FinanceLayout title="我的订单">
      <Text style={{ color: t.fgMuted }}>
        金额保留购买时的订单记录。已支付与已完成分别显示，到账以实际流水为准。
      </Text>
      <FinanceButton
        label="刷新订单"
        disabled={query.isFetching}
        onPress={() => void query.refresh()}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {statuses.map((value) => (
            <FinanceButton
              key={value ?? "all"}
              label={value ? orderStatusLabel[value] : "全部订单"}
              disabled={status === value}
              onPress={() => setStatus(value)}
            />
          ))}
        </View>
      </ScrollView>
      {query.isPending ? (
        <Text style={{ color: t.fgMuted }}>正在读取订单…</Text>
      ) : null}
      <FinanceError
        error={query.error}
        label={nextError ? "重试加载更多订单" : "重新加载订单"}
        disabled={query.isFetching}
        onRetry={() =>
          void (nextError ? query.fetchNextPage() : query.refresh())
        }
      />
      {!query.error && query.isSuccess && rows.length === 0 ? (
        <Text style={{ color: t.fgMuted }}>暂无订单</Text>
      ) : null}
      {rows.map((row) => (
        <OrderSummaryCard key={row.id} order={row} />
      ))}
      {query.hasNextPage && !nextError ? (
        <FinanceButton
          label={
            query.isFetchingNextPage ? "正在加载更多订单…" : "加载更多订单"
          }
          disabled={query.isFetching}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
      {rows.length > 0 && !query.hasNextPage && !query.error ? (
        <Text style={{ color: t.fgMuted }}>已显示全部订单</Text>
      ) : null}
    </FinanceLayout>
  );
}
