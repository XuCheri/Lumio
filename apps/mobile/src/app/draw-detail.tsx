import { useLocalSearchParams } from "expo-router";
import { AccountRequired } from "@/components/account-required";
import {
  FinanceLayout,
  FinanceButton,
  FinanceError,
} from "@/components/finance/ui";
import { DrawCard } from "@/components/assets/cards";
import { AssetText } from "@/components/assets/common";
import { useDrawLibraryDetail } from "@/hooks/use-asset-library";
import { useFinanceAccount } from "@/hooks/use-finance";
import { USE_REAL_API } from "@/lib/http";
export default function DetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>(),
    account = useFinanceAccount();
  const id = typeof params.id === "string" ? params.id : "";
  if (!USE_REAL_API)
    return (
      <FinanceLayout title="抽取详情">
        <AssetText>演示模式不提供真实抽取记录档案。</AssetText>
      </FinanceLayout>
    );
  return (
    <AccountRequired returnTo={`/draw-detail?id=${encodeURIComponent(id)}`}>
      <Detail key={`${account.userId}:${account.epoch}:${id}`} id={id} />
    </AccountRequired>
  );
}
function Detail({ id }: { id: string }) {
  const query = useDrawLibraryDetail(id);
  return (
    <FinanceLayout title="抽取详情">
      {!id ? (
        <AssetText>抽取记录地址不完整</AssetText>
      ) : (
        <>
          <FinanceButton
            label="刷新抽取详情"
            disabled={query.isFetching}
            onPress={() => void query.refresh()}
          />
          {query.isPending ? <AssetText>正在读取抽取记录…</AssetText> : null}
          <FinanceError
            error={query.error}
            label="重新加载抽取详情"
            disabled={query.isFetching}
            onRetry={() => void query.refresh()}
          />
          {query.data ? <DrawCard draw={query.data} detail /> : null}
        </>
      )}
    </FinanceLayout>
  );
}
