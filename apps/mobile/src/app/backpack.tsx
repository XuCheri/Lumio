import { useState } from "react";
import { TextInput, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { AccountRequired } from "@/components/account-required";
import { FinanceLayout, FinanceButton } from "@/components/finance/ui";
import { AssetCard } from "@/components/assets/cards";
import {
  AssetFilter,
  AssetNextPage,
  AssetPanel,
  AssetQueryStatus,
  AssetText,
} from "@/components/assets/common";
import DemoBackpack from "@/components/assets/demo-backpack";
import { useAssetLibrary } from "@/hooks/use-asset-library";
import { useFinanceAccount } from "@/hooks/use-finance";
import { USE_REAL_API } from "@/lib/http";
import { collectedFinanceItems } from "@/lib/finance-state";
import type { AssetFilters } from "@/lib/asset-library";
import { useTokens } from "@/theme/tokens";
export default function BackpackScreen() {
  const account = useFinanceAccount();
  if (!USE_REAL_API) return <DemoBackpack />;
  return (
    <AccountRequired returnTo="/backpack">
      <Backpack key={`${account.userId}:${account.epoch}`} />
    </AccountRequired>
  );
}
function Backpack() {
  const t = useTokens(),
    router = useRouter();
  const [search, setSearch] = useState(""),
    [filters, setFilters] = useState<AssetFilters>({});
  const query = useAssetLibrary(filters),
    first = query.data?.pages[0],
    rows = collectedFinanceItems(query.data?.pages);
  const change = (key: keyof AssetFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value || undefined }));
  return (
    <FinanceLayout title="我的背包">
      {first ? (
        <View testID="library-stats">
          <AssetPanel>
            <AssetText heading>我的全部作品</AssetText>
            <AssetText>
              已收集 {first.stats.uniqueItems} 款 · 共获得{" "}
              {first.stats.totalCopies} 份
            </AssetText>
            <AssetText>
              重复获得 {first.stats.duplicateCopies} 份 · 权益记录{" "}
              {first.stats.entitlementCount} 条
            </AssetText>
            <AssetText>抽取记录 {first.stats.drawCount} 次</AssetText>
          </AssetPanel>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <FinanceButton
          label="我的权益"
          onPress={() => router.push("/entitlements" as Href)}
        />
        <FinanceButton
          label="抽取记录"
          onPress={() => router.push("/draws" as Href)}
        />
        <FinanceButton
          label="刷新背包"
          disabled={query.isFetching}
          onPress={() => void query.refresh()}
        />
      </View>
      <TextInput
        accessibilityLabel="搜索作品"
        placeholder="搜索作品名称"
        value={search}
        maxLength={80}
        onChangeText={setSearch}
        returnKeyType="search"
        onSubmitEditing={() => change("q", search.trim())}
        style={{
          color: t.fg,
          backgroundColor: t.surfaceMuted,
          padding: 14,
          borderRadius: 14,
        }}
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <FinanceButton
          label="搜索"
          onPress={() => change("q", search.trim())}
        />
        <FinanceButton
          label="清除筛选"
          onPress={() => {
            setSearch("");
            setFilters({});
          }}
        />
      </View>
      <AssetFilter
        title="稀有度"
        value={filters.rarity ?? ""}
        options={[
          { value: "", label: "全部" },
          { value: "normal", label: "常规" },
          { value: "rare", label: "稀有" },
          { value: "hidden", label: "隐藏" },
        ]}
        onChange={(value) => change("rarity", value)}
      />
      {first ? (
        <>
          <AssetFilter
            title="题材"
            value={filters.theme ?? ""}
            options={[
              { value: "", label: "全部" },
              ...first.filters.themes.map((value) => ({ value, label: value })),
            ]}
            onChange={(value) => change("theme", value)}
          />
          <AssetFilter
            title="商家"
            value={filters.merchantId ?? ""}
            options={[
              { value: "", label: "全部" },
              ...first.filters.merchants.map((merchant) => ({
                value: merchant.id,
                label: merchant.displayName,
              })),
            ]}
            onChange={(value) => change("merchantId", value)}
          />
          <AssetText>
            符合筛选 {first.total} 款 · 已显示 {rows.length} 款
          </AssetText>
        </>
      ) : null}
      <AssetQueryStatus query={query} noun="作品" />
      {!query.error && query.isSuccess && !rows.length ? (
        <AssetText>
          {first?.stats.uniqueItems === 0 ? "还没有藏品" : "没有符合条件的作品"}
        </AssetText>
      ) : null}
      {rows.map((asset) => (
        <AssetCard key={asset.id} asset={asset} />
      ))}
      <AssetNextPage query={query} noun="作品" count={rows.length} />
    </FinanceLayout>
  );
}
