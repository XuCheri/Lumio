import { useLocalSearchParams } from "expo-router";
import { AccountRequired } from "@/components/account-required";
import {
  FinanceLayout,
  FinanceButton,
  FinanceError,
} from "@/components/finance/ui";
import { EntitlementCard } from "@/components/assets/cards";
import { AssetText } from "@/components/assets/common";
import { useEntitlementLibraryDetail } from "@/hooks/use-asset-library";
import { useFinanceAccount } from "@/hooks/use-finance";
import { USE_REAL_API } from "@/lib/http";
export default function DetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>(),
    account = useFinanceAccount();
  const id = typeof params.id === "string" ? params.id : "";
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="权益详情">
        <AssetText>演示模式不提供真实权益档案。</AssetText>
      </FinanceLayout>
    );
  return (
    <AccountRequired
      returnTo={`/entitlement-detail?id=${encodeURIComponent(id)}`}
    >
      <Detail key={`${account.userId}:${account.epoch}:${id}`} id={id} />
    </AccountRequired>
  );
}
function Detail({ id }: { id: string }) {
  const query = useEntitlementLibraryDetail(id);
  return (
    <FinanceLayout title="权益详情">
      {!id ? (
        <AssetText>权益地址不完整</AssetText>
      ) : (
        <>
          <FinanceButton
            label="刷新权益详情"
            disabled={query.isFetching}
            onPress={() => void query.refresh()}
          />
          {query.isPending ? <AssetText>正在读取权益…</AssetText> : null}
          <FinanceError
            error={query.error}
            label="重新加载权益详情"
            disabled={query.isFetching}
            onRetry={() => void query.refresh()}
          />
          {query.data ? (
            <EntitlementCard entitlement={query.data} detail />
          ) : null}
        </>
      )}
    </FinanceLayout>
  );
}
