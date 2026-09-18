import { View } from "react-native";
import { useRouter, type Href } from "expo-router";
import {
  drawModeLabel,
  rarityLabel,
  type AssetLibraryItem,
  type EntitlementLibraryItem,
  type HistoricalAssetPool,
  type DrawLibraryItem,
} from "@lumio/shared";
import { FinanceButton } from "@/components/finance/ui";
import { AssetPanel, AssetText, ArtworkPreview } from "./common";
import { PermissionStatus } from "./permission-status";
import { financeDate } from "@/lib/finance-state";
import {
  drawChargeLabel,
  entitlementKindLabel,
  licenseLabel,
  recordedEntitlementStatus,
} from "@/lib/asset-library-state";

export const assetTitle = (asset: AssetLibraryItem) =>
  asset.item.title || "未记录名称的作品";

export function HistoricalPool({ pool }: { pool: HistoricalAssetPool }) {
  return (
    <>
      <AssetText>
        来源奖池：{pool.title ?? "历史名称未记录"} · 第 {pool.version} 版
      </AssetText>
      <AssetText>
        商家：{pool.merchant?.displayName ?? "历史商家未记录"}
      </AssetText>
      <AssetText>
        题材：{pool.themes.length ? pool.themes.join("、") : "历史题材未记录"}
      </AssetText>
    </>
  );
}

export function AssetCard({
  asset,
  detail = false,
}: {
  asset: AssetLibraryItem;
  detail?: boolean;
}) {
  const router = useRouter(),
    title = assetTitle(asset);
  return (
    <View testID={`asset-${asset.id}`}>
      <AssetPanel>
        <ArtworkPreview
          uri={asset.item.previewUrl}
          title={title}
          testID={`library-preview-${asset.id}`}
        />
        <AssetText heading>{title}</AssetText>
        <AssetText>
          {asset.item.rarity
            ? rarityLabel[asset.item.rarity]
            : "历史稀有度未记录"}{" "}
          · 已获得 {asset.count} 份
        </AssetText>
        <AssetText>
          画师：
          {asset.item.artists.length
            ? asset.item.artists.map((artist) => artist.displayName).join("、")
            : "历史署名未记录"}
        </AssetText>
        <HistoricalPool pool={asset.pool} />
        <AssetText>最近获得：{financeDate(asset.latestAcquiredAt)}</AssetText>
        {asset.historyIncomplete ? (
          <AssetText>部分历史信息未记录</AssetText>
        ) : null}
        {!detail ? (
          <FinanceButton
            label="查看作品"
            accessibilityLabel={`查看作品：${title}`}
            onPress={() =>
              router.push(
                `/asset-detail?id=${encodeURIComponent(asset.id)}` as Href,
              )
            }
          />
        ) : null}
      </AssetPanel>
    </View>
  );
}

export function EntitlementCard({
  entitlement: e,
  detail = false,
  preview = true,
}: {
  entitlement: EntitlementLibraryItem;
  detail?: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  return (
    <View testID={`entitlement-${e.id}`}>
      <AssetPanel>
        {preview ? (
          <ArtworkPreview
            uri={e.previewUrl}
            title={e.title}
            testID={`rights-preview-${e.id}`}
          />
        ) : null}
        <AssetText heading>{e.title}</AssetText>
        <PermissionStatus entitlement={e} reason />
        <AssetText>许可：{licenseLabel(e.license)}</AssetText>
        <AssetText>
          画师：
          {e.artists.length
            ? e.artists.map((artist) => artist.displayName).join("、")
            : "历史署名未记录"}
        </AssetText>
        <AssetText>
          商家：{e.merchant?.displayName ?? "历史商家未记录"}
        </AssetText>
        <AssetText>获得时间：{financeDate(e.acquiredAt)}</AssetText>
        {detail ? (
          <>
            <AssetText>授权方式：{entitlementKindLabel(e.kind)}</AssetText>
            <AssetText>
              剩余次数：
              {e.remainingUses === null
                ? e.kind === "perpetual_unlimited"
                  ? "不限次数"
                  : "未记录"
                : e.remainingUses}
            </AssetText>
            <AssetText>
              有效期：
              {e.expiresAt
                ? financeDate(e.expiresAt)
                : e.kind === "perpetual_unlimited"
                  ? "无到期时间"
                  : "未记录"}
            </AssetText>
            <AssetText>
              记录状态：{recordedEntitlementStatus(e.status)}
            </AssetText>
            <AssetText>记录编号：{e.traceId}</AssetText>
            {e.sourceState === "recorded" && e.source ? (
              <>
                <HistoricalPool pool={e.source.pool} />
                <FinanceButton
                  label="查看取得记录"
                  onPress={() =>
                    router.push(
                      `/draw-detail?id=${encodeURIComponent(e.source!.drawId)}` as Href,
                    )
                  }
                />
                {e.source.assetId ? (
                  <FinanceButton
                    label="查看对应作品"
                    onPress={() =>
                      router.push(
                        `/asset-detail?id=${encodeURIComponent(e.source!.assetId!)}` as Href,
                      )
                    }
                  />
                ) : null}
              </>
            ) : (
              <AssetText>
                {e.sourceState === "inconsistent"
                  ? "取得来源暂不可确认"
                  : "取得来源未记录"}
              </AssetText>
            )}
          </>
        ) : (
          <FinanceButton
            label="查看权益"
            accessibilityLabel={`查看权益：${e.title}`}
            onPress={() =>
              router.push(
                `/entitlement-detail?id=${encodeURIComponent(e.id)}` as Href,
              )
            }
          />
        )}
      </AssetPanel>
    </View>
  );
}

export function DrawCard({
  draw,
  detail = false,
}: {
  draw: DrawLibraryItem;
  detail?: boolean;
}) {
  const router = useRouter();
  return (
    <View testID={`draw-${draw.id}`}>
      <AssetPanel>
        <AssetText heading>
          {drawModeLabel[draw.mode]} · {draw.quantity} 抽
        </AssetText>
        <HistoricalPool pool={draw.pool} />
        <AssetText>{financeDate(draw.createdAt)}</AssetText>
        <AssetText>
          {drawChargeLabel(draw.chargedDiamonds, draw.chargedTickets)}
        </AssetText>
        <AssetText>
          抽取后余额：钻石 {draw.walletAfterDiamonds} · 扭蛋券{" "}
          {draw.walletAfterTickets}
        </AssetText>
        {draw.results.map((result) => (
          <AssetPanel key={result.id}>
            <ArtworkPreview
              uri={result.previewUrl}
              title={result.title || "未记录名称的作品"}
              testID={`result-preview-${result.id}`}
            />
            <AssetText heading>{result.title ?? "未记录名称的作品"}</AssetText>
            <AssetText>
              {result.rarity ? rarityLabel[result.rarity] : "历史稀有度未记录"}
              {result.duplicate ? " · 重复获得" : " · 本版本首次获得"}
            </AssetText>
            <AssetText>
              画师：
              {result.artists.length
                ? result.artists.map((artist) => artist.displayName).join("、")
                : "历史署名未记录"}
            </AssetText>
            {result.assetId ? (
              <FinanceButton
                label="查看所得作品"
                accessibilityLabel={`查看所得作品：${result.title ?? "未记录名称的作品"}`}
                onPress={() =>
                  router.push(
                    `/asset-detail?id=${encodeURIComponent(result.assetId!)}` as Href,
                  )
                }
              />
            ) : null}
            {result.entitlementId ? (
              <FinanceButton
                label="查看所得权益"
                accessibilityLabel={`查看所得权益：${result.title ?? "未记录名称的作品"}`}
                onPress={() =>
                  router.push(
                    `/entitlement-detail?id=${encodeURIComponent(result.entitlementId!)}` as Href,
                  )
                }
              />
            ) : null}
          </AssetPanel>
        ))}
        {!detail ? (
          <FinanceButton
            label="查看抽取详情"
            accessibilityLabel={`查看抽取详情：${draw.id}`}
            onPress={() =>
              router.push(
                `/draw-detail?id=${encodeURIComponent(draw.id)}` as Href,
              )
            }
          />
        ) : null}
      </AssetPanel>
    </View>
  );
}
