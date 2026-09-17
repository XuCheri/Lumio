import { Text } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { AccountRequired } from "@/components/account-required";
import {
  FinanceButton,
  FinanceError,
  FinanceLayout,
  FinanceLedgerRows,
  OrderSummaryCard,
} from "@/components/finance/ui";
import { useFinanceAccount, useOwnOrder } from "@/hooks/use-finance";
import { USE_REAL_API } from "@/lib/http";
import { collectedFinanceItems } from "@/lib/finance-state";
import { useTokens } from "@/theme/tokens";
export default function OrderDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>(),
    account = useFinanceAccount();
  const id = typeof params.id === "string" ? params.id : "";
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="订单详情">
        <Text>演示模式不提供真实订单记录。</Text>
      </FinanceLayout>
    );
  return (
    <AccountRequired returnTo={`/order-detail?id=${encodeURIComponent(id)}`}>
      <Detail key={`${account.userId}:${account.epoch}:${id}`} id={id} />
    </AccountRequired>
  );
}
function Detail({ id }: { id: string }) {
  const t = useTokens(),
    query = useOwnOrder(id),
    order = query.data?.pages[0]?.order;
  const rows = collectedFinanceItems(query.data?.pages.map((p) => p.ledger));
  const nextError = query.isFetchNextPageError;
  return (
    <FinanceLayout title="订单详情">
      {!id ? (
        <Text accessibilityRole="alert" style={{ color: t.fg }}>
          订单地址不完整
        </Text>
      ) : (
        <>
          <FinanceButton
            label="刷新订单详情"
            disabled={query.isFetching}
            onPress={() => void query.refresh()}
          />
          {query.isPending ? (
            <Text style={{ color: t.fgMuted }}>正在读取订单…</Text>
          ) : null}
          <FinanceError
            error={query.error}
            label={nextError ? "重试加载更多关联流水" : "重新加载订单详情"}
            disabled={query.isFetching}
            onRetry={() =>
              void (nextError ? query.fetchNextPage() : query.refresh())
            }
          />
          {order ? (
            <>
              <OrderSummaryCard order={order} detail />
              <Text
                accessibilityRole="header"
                style={{ color: t.fg, fontWeight: "800", fontSize: 17 }}
              >
                关联流水
              </Text>
              <Text style={{ color: t.fgMuted }}>
                这里只展示该订单关联的实际入账与支出，不根据订单金额推算余额。
              </Text>
              <FinanceLedgerRows items={rows} showOrder={false} />
              {!query.error && rows.length === 0 ? (
                <Text style={{ color: t.fgMuted }}>暂无关联流水</Text>
              ) : null}
            </>
          ) : null}
          {query.hasNextPage && !nextError ? (
            <FinanceButton
              label={
                query.isFetchingNextPage
                  ? "正在加载更多关联流水…"
                  : "加载更多关联流水"
              }
              disabled={query.isFetching}
              onPress={() => void query.fetchNextPage()}
            />
          ) : null}
          {rows.length > 0 && !query.hasNextPage && !query.error ? (
            <Text style={{ color: t.fgMuted }}>已显示全部关联流水</Text>
          ) : null}
        </>
      )}
    </FinanceLayout>
  );
}
