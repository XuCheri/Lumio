import { View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { FinanceButton } from "@/components/finance/ui";
import {
  AssetPanel,
  AssetQueryStatus,
  AssetText,
  ArtworkPreview,
} from "./common";
import { useEntitlementLibrary } from "@/hooks/use-asset-library";
import { collectedFinanceItems } from "@/lib/finance-state";
import { PermissionStatus } from "./permission-status";

export function ProfileAssetGallery() {
  const router = useRouter(),
    query = useEntitlementLibrary(4),
    rows = collectedFinanceItems(query.data?.pages);
  return (
    <View style={{ gap: 12 }}>
      <AssetText heading>我的藏品与权益</AssetText>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <FinanceButton
          label="我的背包"
          onPress={() => router.push("/backpack" as Href)}
        />
        <FinanceButton
          label="更多权益"
          onPress={() => router.push("/entitlements" as Href)}
        />
      </View>
      {query.account.enabled ? (
        <>
          <AssetQueryStatus query={query} noun="权益" />
          {query.data ? (
            <AssetText>共 {query.data.pages[0].total} 条权益记录</AssetText>
          ) : null}
          {!query.error && query.isSuccess && !rows.length ? (
            <AssetText>暂无权益记录</AssetText>
          ) : null}
          {rows.map((e) => (
            <View key={e.id} testID={`entitlement-${e.id}`}>
              <AssetPanel>
                <ArtworkPreview
                  uri={e.previewUrl}
                  title={e.title}
                  testID={`rights-preview-${e.id}`}
                />
                <AssetText heading>{e.title}</AssetText>
                <PermissionStatus entitlement={e} />
                <FinanceButton
                  label="查看权益"
                  accessibilityLabel={`查看权益：${e.title}`}
                  onPress={() =>
                    router.push(
                      `/entitlement-detail?id=${encodeURIComponent(e.id)}` as Href,
                    )
                  }
                />
              </AssetPanel>
            </View>
          ))}
        </>
      ) : (
        <AssetText>登录后查看自己的作品与权益</AssetText>
      )}
    </View>
  );
}
