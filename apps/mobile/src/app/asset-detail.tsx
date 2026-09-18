import { useLocalSearchParams } from "expo-router";
import { AccountRequired } from "@/components/account-required";
import { FinanceButton, FinanceLayout } from "@/components/finance/ui";
import { AssetCard, EntitlementCard } from "@/components/assets/cards";
import {
  AssetNextPage,
  AssetQueryStatus,
  AssetText,
} from "@/components/assets/common";
import { useAssetLibraryDetail } from "@/hooks/use-asset-library";
import { useFinanceAccount } from "@/hooks/use-finance";
import { collectedFinanceItems } from "@/lib/finance-state";
import { USE_REAL_API } from "@/lib/http";
export default function AssetDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>(),
    account = useFinanceAccount();
  const id = typeof params.id === "string" ? params.id : "";
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="作品详情">
        <AssetText>演示模式不提供真实作品档案。</AssetText>
      </FinanceLayout>
    );
  return (
    <AccountRequired returnTo={`/asset-detail?id=${encodeURIComponent(id)}`}>
      <Detail key={`${account.userId}:${account.epoch}:${id}`} id={id} />
    </AccountRequired>
  );
}
function Detail({ id }: { id: string }) {
  const query = useAssetLibraryDetail(id),
    first = query.data?.pages[0];
  const rows = collectedFinanceItems(
    query.data?.pages.map((page) => page.entitlements),
  );
  return (
    <FinanceLayout title="作品详情">
      {!id ? (
        <AssetText>作品地址不完整</AssetText>
      ) : (
        <>
          <FinanceButton
            label="刷新作品详情"
            disabled={query.isFetching}
            onPress={() => void query.refresh()}
          />
          <AssetQueryStatus query={query} noun="获得记录" />
          {first ? (
            <>
              <AssetCard asset={first.asset} detail />
              <AssetText heading>逐次获得记录</AssetText>
              <AssetText>共 {first.entitlements.total} 条权益记录</AssetText>
              {!query.error && !rows.length ? (
                <AssetText>暂无可关联的获得记录</AssetText>
              ) : null}
              {rows.map((e) => (
                <EntitlementCard key={e.id} entitlement={e} preview={false} />
              ))}
            </>
          ) : null}
          <AssetNextPage query={query} noun="获得记录" count={rows.length} />
        </>
      )}
    </FinanceLayout>
  );
}
