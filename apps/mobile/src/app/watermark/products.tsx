import { useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { AccountRequired } from "@/components/account-required";
import { GlassCard } from "@/components/kit";
import {
  ReviewAction,
  ReviewLayout,
} from "@/components/watermark/review-layout";
import { useAccountAccess } from "@/hooks/use-account";
import { authClient } from "@/lib/http";
import { ownProductKey, ownWatermarkProducts } from "@/lib/watermark/products";
import { useTokens } from "@/theme/tokens";

export default function ProductsScreen() {
  const { productId } = useLocalSearchParams<{ productId?: string }>();
  const epoch = useSyncExternalStore(
    authClient.subscribe,
    authClient.getEpoch,
    authClient.getEpoch,
  );
  const account = useAccountAccess();
  const id = typeof productId === "string" ? productId : undefined;
  const route = `/watermark/products${id ? `?productId=${encodeURIComponent(id)}` : ""}`;
  return (
    <AccountRequired returnTo={route}>
      <Products
        key={`${account.userId}:${epoch}:${id ?? ""}`}
        productId={id}
        epoch={epoch}
      />
    </AccountRequired>
  );
}
function Products({ productId, epoch }: { productId?: string; epoch: number }) {
  const account = useAccountAccess(),
    t = useTokens(),
    router = useRouter();
  const [page, setPage] = useState(1);
  const key = ownProductKey(account.userId, epoch);
  const list = useQuery({
    queryKey: [...key, "list", page],
    queryFn: ({ signal }) => ownWatermarkProducts.list(page, signal),
    enabled: account.enabled && !productId,
    retry: false,
    gcTime: 0,
  });
  const product = useQuery({
    queryKey: [...key, productId],
    queryFn: ({ signal }) => ownWatermarkProducts.get(productId!, signal),
    enabled: account.enabled && !!productId,
    retry: false,
    gcTime: 0,
  });
  const versions = useQuery({
    queryKey: [...key, productId, "versions", page],
    queryFn: ({ signal }) =>
      ownWatermarkProducts.versions(productId!, page, signal),
    enabled: account.enabled && !!productId,
    retry: false,
    gcTime: 0,
  });
  const error = productId ? (product.error ?? versions.error) : list.error;
  const busy = productId
    ? product.isFetching || versions.isFetching
    : list.isFetching;
  const total = (productId ? versions.data?.total : list.data?.total) ?? 0;
  const loaded = productId ? !!product.data && !!versions.data : !!list.data;
  function refresh() {
    if (productId) {
      void product.refetch();
      void versions.refetch();
    } else void list.refetch();
  }
  return (
    <ReviewLayout title="我的商品版本">
      <Text style={{ color: t.fgMuted }}>
        已通过审核的固定版本，仅供作者本人试运行。商品仍在筹备中，尚未公开售卖。
      </Text>
      {!account.isRealApi ? (
        <Text style={{ color: t.fg }}>
          演示模式不提供商品试运行，请连接正式服务后使用。
        </Text>
      ) : (
        <>
          {productId ? (
            <ReviewAction
              label="返回商品列表"
              onPress={() => router.replace("/watermark/products" as Href)}
            />
          ) : null}
          <ReviewAction
            label="刷新商品版本"
            disabled={busy}
            onPress={refresh}
          />
          {busy ? (
            <Text style={{ color: t.fgMuted }}>正在加载商品版本…</Text>
          ) : null}
          {error ? (
            <View accessibilityRole="alert">
              <Text style={{ color: t.fg }}>
                无法加载商品版本，请返回列表或重试
              </Text>
              <Text style={{ color: t.fgMuted }}>{error.message}</Text>
              <ReviewAction
                label="重新加载"
                disabled={busy}
                onPress={refresh}
              />
            </View>
          ) : null}
          {!error && productId && product.data ? (
            <GlassCard>
              <Text
                accessibilityRole="header"
                style={{ color: t.fg, fontSize: 19, fontWeight: "800" }}
              >
                {product.data.title}
              </Text>
              <Text style={{ color: t.fgMuted }}>
                {product.data.description}
              </Text>
              <Text style={{ color: t.fgMuted }}>
                {product.data.unavailableReason ??
                  "可试运行固定版本；这里的资料修改不会改变已固定的作品内容。"}
              </Text>
            </GlassCard>
          ) : null}
          {!error && loaded && total === 0 ? (
            <Text style={{ color: t.fg }}>暂无商品版本</Text>
          ) : null}
          {!error && !productId
            ? list.data?.items.map((row) => (
                <View key={row.id} testID={`product-${row.id}`}>
                  <GlassCard>
                    <Text
                      style={{ color: t.fg, fontSize: 18, fontWeight: "700" }}
                    >
                      {row.title}
                    </Text>
                    <Text style={{ color: t.fgMuted }}>{row.description}</Text>
                    <Text style={{ color: t.fgMuted }}>
                      {row.versionCount} 个固定版本 ·{" "}
                      {row.status === "archived" ? "已归档" : "筹备中"}
                    </Text>
                    <ReviewAction
                      label="查看商品版本"
                      accessibilityLabel={`查看商品：${row.title}`}
                      onPress={() =>
                        router.push(
                          `/watermark/products?productId=${encodeURIComponent(row.id)}` as Href,
                        )
                      }
                    />
                  </GlassCard>
                </View>
              ))
            : null}
          {!error && productId
            ? versions.data?.items.map((row) => (
                <View key={row.id} testID={`product-version-${row.id}`}>
                  <GlassCard>
                    <Text style={{ color: t.fg, fontWeight: "700" }}>
                      第 {row.version} 版 · {row.title}
                    </Text>
                    <Text style={{ color: t.fgMuted }}>{row.description}</Text>
                    <Text style={{ color: t.fgMuted }}>
                      固定自草稿第 {row.draftRevision} 版 ·{" "}
                      {new Date(row.createdAt).toLocaleDateString("zh-CN")}
                    </Text>
                    <ReviewAction
                      label={`试运行第 ${row.version} 版`}
                      disabled={!product.data?.canRender}
                      onPress={() =>
                        router.push(
                          `/watermark/product-apply?productId=${encodeURIComponent(productId)}&versionId=${encodeURIComponent(row.id)}` as Href,
                        )
                      }
                    />
                  </GlassCard>
                </View>
              ))
            : null}
          <View style={{ flexDirection: "row", gap: 12 }}>
            <ReviewAction
              label="上一页"
              disabled={busy || page === 1}
              onPress={() => setPage((p) => p - 1)}
            />
            <Text style={{ color: t.fg }}>第 {page} 页</Text>
            <ReviewAction
              label="下一页"
              disabled={busy || !loaded || page * 20 >= total}
              onPress={() => setPage((p) => p + 1)}
            />
          </View>
        </>
      )}
    </ReviewLayout>
  );
}
