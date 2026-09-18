import { AccountRequired } from "@/components/account-required";
import { FinanceLayout, FinanceButton } from "@/components/finance/ui";
import { DrawCard } from "@/components/assets/cards";
import {
  AssetNextPage,
  AssetQueryStatus,
  AssetText,
} from "@/components/assets/common";
import { useDrawLibrary } from "@/hooks/use-asset-library";
import { useFinanceAccount } from "@/hooks/use-finance";
import { collectedFinanceItems } from "@/lib/finance-state";
import { USE_REAL_API } from "@/lib/http";
export default function LibraryScreen() {
  const account = useFinanceAccount();
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="抽取记录">
        <AssetText>演示模式不提供真实抽取记录档案。</AssetText>
      </FinanceLayout>
    );
  return (
    <AccountRequired returnTo="/draws">
      <Library key={`${account.userId}:${account.epoch}`} />
    </AccountRequired>
  );
}
function Library() {
  const query = useDrawLibrary(),
    rows = collectedFinanceItems(query.data?.pages);
  return (
    <FinanceLayout title="抽取记录">
      <FinanceButton
        label="刷新抽取记录"
        disabled={query.isFetching}
        onPress={() => void query.refresh()}
      />
      {query.data ? (
        <AssetText>共 {query.data.pages[0].total} 次抽取</AssetText>
      ) : null}
      <AssetQueryStatus query={query} noun="抽取记录" />
      {!query.error && query.isSuccess && !rows.length ? (
        <AssetText>暂无抽取记录</AssetText>
      ) : null}
      {rows.map((row) => (
        <DrawCard key={row.id} draw={row} />
      ))}
      <AssetNextPage query={query} noun="抽取记录" count={rows.length} />
    </FinanceLayout>
  );
}
