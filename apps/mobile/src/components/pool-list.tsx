import { useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react-native";
import type { PoolCollectionKind } from "@lumio/shared";
import { SceneBackground } from "@/components/scene-bg";
import { api } from "@/lib/api";
import { USE_REAL_API } from "@/lib/http";
import {
  useCollectionList,
  useCollectionMutation,
} from "@/hooks/use-pool-collections";
import { useAccountRedirect } from "@/hooks/use-account-redirect";
import { useSession } from "@/store/session";
import { useCollections } from "@/store/collections";
import {
  displayFont,
  imageCardEdge,
  imageTitleInk,
  imageTitleWashColors,
  imageTextBubble,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";

type PoolListProps = {
  title: string;
  kind?: PoolCollectionKind;
  ids?: string[];
  emptyText: string;
};
export function PoolListScreen(props: PoolListProps) {
  const userId = useSession((state) =>
    state.isAuthed ? state.user?.id : null,
  );
  return (
    <PoolListContent
      key={`${USE_REAL_API ? (userId ?? "guest") : "demo"}:${props.kind ?? "public"}`}
      {...props}
    />
  );
}
function PoolListContent({ title, kind, ids, emptyText }: PoolListProps) {
  const t = useTokens(),
    router = useRouter();
  const [page, setPage] = useState(1);
  const personal = USE_REAL_API && !!kind;
  const records = useCollectionList(kind ?? "favorites", page, !!kind);
  const mutation = useCollectionMutation();
  useAccountRedirect(
    kind === "favorites" ? "/favorites" : "/history",
    personal,
  );
  const localIds = useCollections((state) =>
    kind === "favorites" ? state.favorites : state.browsed,
  );
  const toggleLocal = useCollections((state) => state.toggleFavorite);
  const pools = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const daily = useQuery({
    queryKey: ["dailyFree"],
    queryFn: api.getDailyFreePool,
    enabled: !USE_REAL_API,
  });
  const map = new Map(
    [...(daily.data ? [daily.data] : []), ...(pools.data ?? [])].map((pool) => [
      pool.id,
      pool,
    ]),
  );
  const entries = personal
    ? (records.data?.items ?? [])
    : (ids ?? localIds).map((poolId) => ({ poolId, recordedAt: "" }));
  const total = personal ? (records.data?.total ?? 0) : entries.length;
  if (
    personal &&
    records.data &&
    page > Math.max(1, Math.ceil(records.data.total / 20))
  ) {
    setPage(Math.max(1, Math.ceil(records.data.total / 20)));
  }
  const loading =
    pools.isPending ||
    (!USE_REAL_API && daily.isPending) ||
    (personal && (!records.account.ready || records.isPending));
  const error =
    (personal ? records.error?.message : "") ||
    pools.error?.message ||
    (!USE_REAL_API ? daily.error?.message : "");
  async function refresh() {
    const results = await Promise.all([
      pools.refetch(),
      ...(personal
        ? [records.refetch()]
        : !USE_REAL_API
          ? [daily.refetch()]
          : []),
    ]);
    if (results.every((result) => result.isSuccess)) mutation.reset();
  }
  const button = (
    label: string,
    action: () => void,
    disabled = false,
    options?: { accessibleLabel: string; testID: string },
  ) => (
    <Pressable
      testID={options?.testID}
      accessibilityRole="button"
      accessibilityLabel={options?.accessibleLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={action}
      style={{ padding: 12, opacity: disabled ? 0.45 : 1 }}
    >
      <Text style={{ color: t.aqua, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top"]}>
          <View
            style={{
              height: 58,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回"
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace("/(tabs)/profile")
              }
              hitSlop={8}
              style={{ position: "absolute", left: 22, padding: 10 }}
            >
              <ChevronLeft size={20} color={t.fg} />
            </Pressable>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 19,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              {title}
            </Text>
          </View>
          <View style={{ paddingHorizontal: 22, gap: 12 }}>
            {button(
              "重新加载",
              () => void refresh(),
              loading ||
                mutation.busy ||
                (personal && !records.account.enabled),
            )}
            {loading ? (
              <ActivityIndicator
                accessibilityLabel="正在读取收藏和浏览记录"
                color={t.aqua}
              />
            ) : null}
            {error ? (
              <Text accessibilityRole="alert" style={{ color: t.danger }}>
                {error}，请刷新重试。
              </Text>
            ) : null}
            {mutation.error ? (
              <View>
                <Text accessibilityRole="alert" style={{ color: t.danger }}>
                  {mutation.error}
                </Text>
                {button(
                  "重试取消收藏",
                  () => {
                    if (mutation.attempt)
                      void mutation.setFavorite(mutation.attempt.poolId, false);
                  },
                  mutation.busy,
                )}
              </View>
            ) : null}
            {!loading && !error && (!personal || records.account.enabled) ? (
              <>
                {entries.length === 0 ? (
                  <View
                    style={[
                      {
                        padding: 34,
                        alignItems: "center",
                        gap: 14,
                        borderRadius: 23,
                        backgroundColor: "rgba(255,255,255,0.24)",
                      },
                      softCardEdge(23),
                    ]}
                  >
                    <Text style={{ fontSize: 30 }}>🗂️</Text>
                    <Text style={{ color: t.fgMuted, textAlign: "center" }}>
                      {emptyText}
                    </Text>
                    {button("去扭蛋商城", () => router.replace("/(tabs)/mall"))}
                  </View>
                ) : (
                  entries.map((entry) => {
                    const pool = map.get(entry.poolId);
                    return (
                      <View
                        key={entry.poolId}
                        testID={`collection-entry-${entry.poolId}`}
                        style={{ gap: 4 }}
                      >
                        {pool ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`查看奖池 ${pool.title}`}
                            onPress={() =>
                              router.push(`/pool/${pool.id}` as Href)
                            }
                            style={[
                              {
                                height: 156,
                                borderRadius: 20,
                                overflow: "hidden",
                                backgroundColor: t.surfaceMuted,
                              },
                              imageCardEdge(20),
                            ]}
                          >
                            <Image
                              accessibilityLabel={`${pool.title}封面`}
                              source={pool.coverUrl}
                              style={{ width: "100%", height: "100%" }}
                              contentFit="cover"
                              transition={140}
                            />
                            <LinearGradient
                              colors={imageTitleWashColors}
                              locations={[0.58, 0.82, 1]}
                              style={{
                                position: "absolute",
                                inset: 0,
                                justifyContent: "flex-end",
                                padding: 15,
                              }}
                            >
                              <View style={imageTextBubble}>
                                <Text
                                  style={{
                                    color: imageTitleInk,
                                    fontSize: 17,
                                    fontWeight: "900",
                                  }}
                                >
                                  {pool.title}
                                </Text>
                                <Text
                                  style={{ color: imageTitleInk, fontSize: 12 }}
                                >
                                  {pool.shopName} ·{" "}
                                  {pool.unitPrice.amount === 0
                                    ? "会员免费"
                                    : `${pool.unitPrice.amount}💎/抽`}
                                </Text>
                              </View>
                            </LinearGradient>
                          </Pressable>
                        ) : (
                          <View
                            style={{
                              borderRadius: 20,
                              padding: 20,
                              backgroundColor: t.surfaceMuted,
                            }}
                          >
                            <Text style={{ fontWeight: "800", color: t.fg }}>
                              该奖池当前不可用
                            </Text>
                            <Text style={{ color: t.fgMuted }}>
                              该奖池已下架或当前不可访问，记录仍为你保留。
                            </Text>
                          </View>
                        )}
                        {entry.recordedAt ? (
                          <Text style={{ color: t.fgMuted, fontSize: 11 }}>
                            {kind === "favorites" ? "收藏于" : "浏览于"}{" "}
                            {new Date(entry.recordedAt).toLocaleString("zh-CN")}
                          </Text>
                        ) : null}
                        {kind === "favorites"
                          ? button(
                              "取消收藏",
                              () =>
                                USE_REAL_API
                                  ? void mutation.setFavorite(
                                      entry.poolId,
                                      false,
                                    )
                                  : toggleLocal(entry.poolId),
                              mutation.busy || !!mutation.attempt,
                              {
                                accessibleLabel: pool
                                  ? `取消收藏 ${pool.title}`
                                  : "取消收藏不可用奖池",
                                testID: `collection-remove-${entry.poolId}`,
                              },
                            )
                          : null}
                      </View>
                    );
                  })
                )}
                {personal && total > 0 ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    {button(
                      "上一页",
                      () => setPage((value) => value - 1),
                      page <= 1 || mutation.busy,
                    )}
                    <Text style={{ color: t.fg }}>
                      第 {page} / {Math.max(1, Math.ceil(total / 20))} 页 · 共{" "}
                      {total} 条
                    </Text>
                    {button(
                      "下一页",
                      () => setPage((value) => value + 1),
                      page * 20 >= total || mutation.busy,
                    )}
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}
