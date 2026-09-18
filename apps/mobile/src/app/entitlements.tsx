import { AccountRequired } from "@/components/account-required";
import { FinanceLayout, FinanceButton } from "@/components/finance/ui";
import { EntitlementCard } from "@/components/assets/cards";
import {
  AssetNextPage,
  AssetQueryStatus,
  AssetText,
} from "@/components/assets/common";
import { useEntitlementLibrary } from "@/hooks/use-asset-library";
import { useFinanceAccount } from "@/hooks/use-finance";
import { collectedFinanceItems } from "@/lib/finance-state";
import { USE_REAL_API } from "@/lib/http";
export default function LibraryScreen() {
  const account = useFinanceAccount();
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="我的权益">
        <AssetText>演示模式不提供真实权益档案。</AssetText>
      </FinanceLayout>
    );
  return (
    <AccountRequired returnTo="/entitlements">
      <Library key={`${account.userId}:${account.epoch}`} />
    </AccountRequired>
  );
}
function Library() {
  const query = useEntitlementLibrary(),
    rows = collectedFinanceItems(query.data?.pages);
  return (
    <FinanceLayout title="我的权益">
      <FinanceButton
        label="刷新权益"
        disabled={query.isFetching}
        onPress={() => void query.refresh()}
      />
      {query.data ? (
        <AssetText>共 {query.data.pages[0].total} 条权益记录</AssetText>
      ) : null}
      <AssetQueryStatus query={query} noun="权益" />
      {!query.error && query.isSuccess && !rows.length ? (
        <AssetText>暂无权益记录</AssetText>
      ) : null}
      {rows.map((row) => (
        <EntitlementCard key={row.id} entitlement={row} />
      ))}
      <AssetNextPage query={query} noun="权益" count={rows.length} />
    </FinanceLayout>
  );
}
