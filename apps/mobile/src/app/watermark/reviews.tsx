import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  WatermarkReviewStatus,
  watermarkReviewStatusLabel,
  type WatermarkReviewSummary,
  type WatermarkReviewView,
} from "@lumio/shared";
import { AccountRequired } from "@/components/account-required";
import { GlassCard } from "@/components/kit";
import {
  ReviewAction,
  ReviewLayout,
} from "@/components/watermark/review-layout";
import { useSession } from "@/store/session";
import { useTokens } from "@/theme/tokens";
import { authClient } from "@/lib/http";
import {
  assertWatermarkSession,
  watermarkRequestId,
} from "@/lib/watermark/cloud-drafts";
import { reviewQueryKey, watermarkReviews } from "@/lib/watermark/reviews";
import { confirmDialog } from "@/lib/watermark/notify";

export default function ReviewsScreen() {
  return (
    <AccountRequired>
      <Reviews />
    </AccountRequired>
  );
}
function Reviews() {
  const t = useTokens(),
    router = useRouter();
  const userId = useSession((s) => s.user!.id);
  const [page, setPage] = useState(1),
    [status, setStatus] = useState<WatermarkReviewStatus | undefined>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [detail, setDetail] = useState<WatermarkReviewView | null>(null);
  const query = useQuery({
    queryKey: [...reviewQueryKey(userId), page, status],
    queryFn: () => watermarkReviews.list(page, status),
    retry: false,
  });
  const mounted = useRef(true),
    busyRef = useRef(false),
    attempts = useRef(new Map<string, string>());
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function action(row: WatermarkReviewSummary, withdraw: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const epoch = authClient.getEpoch();
    try {
      if (withdraw) {
        const confirmed = await confirmDialog(
          "撤回审核",
          `撤回「${row.title}」第 ${row.draftRevision} 版的审核？`,
          "确认撤回",
        );
        assertWatermarkSession(epoch);
        if (!mounted.current || !confirmed) return;
        const key = `${row.id}:${row.revision}`,
          requestId = attempts.current.get(key) ?? watermarkRequestId();
        attempts.current.set(key, requestId);
        await watermarkReviews.withdraw(row.id, {
          requestId,
          revision: row.revision,
        });
        assertWatermarkSession(epoch);
        if (mounted.current) {
          setDetail(null);
          await query.refetch();
        }
      } else {
        const next = await watermarkReviews.get(row.id);
        assertWatermarkSession(epoch);
        if (mounted.current) setDetail(next);
      }
    } catch (e) {
      if (mounted.current && authClient.getEpoch() === epoch)
        setError(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <ReviewLayout title="我的水印审核">
      <Text style={{ color: t.fgMuted }}>
        这里保留每次提交的版本和审核结果。内容通过后，还需完成商品上架。
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {([undefined, ...WatermarkReviewStatus.options] as const).map(
          (value) => (
            <ReviewAction
              key={value ?? "all"}
              label={value ? watermarkReviewStatusLabel[value] : "全部"}
              disabled={status === value || busy}
              onPress={() => {
                setPage(1);
                setStatus(value);
                setDetail(null);
              }}
            />
          ),
        )}
        <ReviewAction
          label="刷新审核记录"
          disabled={busy || query.isFetching}
          onPress={() => {
            setError("");
            void query.refetch();
          }}
        />
      </View>
      {error || query.error ? (
        <Text accessibilityRole="alert" style={{ color: t.fg }}>
          {error || query.error?.message}
        </Text>
      ) : null}
      {query.isPending ? (
        <Text style={{ color: t.fg }}>正在读取审核记录…</Text>
      ) : null}
      {!query.isPending && !query.isError && !query.data?.items.length ? (
        <Text style={{ color: t.fgMuted }}>还没有对应的审核记录</Text>
      ) : null}
      {query.data?.items.map((row) => (
        <GlassCard key={row.id} style={{ padding: 20, gap: 12 }}>
          <Text style={{ color: t.fg, fontSize: 18, fontWeight: "800" }}>
            {row.title}
          </Text>
          <Text style={{ color: t.fg }}>
            第 {row.draftRevision} 版 · {watermarkReviewStatusLabel[row.status]}
          </Text>
          <Text style={{ color: t.fgMuted }}>{row.description}</Text>
          {row.reason ? (
            <Text style={{ color: t.fg }}>审核意见：{row.reason}</Text>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <ReviewAction
              label="提交详情"
              accessibilityLabel={`查看「${row.title}」提交详情`}
              disabled={busy}
              onPress={() => {
                void action(row, false);
              }}
            />
            <ReviewAction
              label="继续编辑"
              disabled={busy}
              onPress={() =>
                router.push({
                  pathname: "/watermark/editor",
                  params: { draftId: row.draftId },
                } as Href)
              }
            />
            {row.status === "pending" ? (
              <ReviewAction
                label="撤回"
                accessibilityLabel={`撤回「${row.title}」`}
                disabled={busy}
                onPress={() => {
                  void action(row, true);
                }}
              />
            ) : null}
          </View>
          {detail?.id === row.id ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: t.fg }}>提交时的替换内容</Text>
              {detail.recipe.slots.map((slot) => (
                <Text key={slot.id} style={{ color: t.fgMuted }}>
                  {slot.label ?? slot.id}
                  {slot.kind === "text"
                    ? `：${slot.default ?? "（未填写）"}`
                    : ""}
                </Text>
              ))}
              <Text style={{ color: t.fgMuted }}>
                提交时间：{new Date(row.createdAt).toLocaleString("zh-CN")}
              </Text>
            </View>
          ) : null}
        </GlassCard>
      ))}
      {query.data && query.data.total > 20 ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <ReviewAction
            label="上一页"
            disabled={page <= 1 || busy}
            onPress={() => setPage((p) => p - 1)}
          />
          <Text style={{ color: t.fg }}>第 {page} 页</Text>
          <ReviewAction
            label="下一页"
            disabled={page * 20 >= query.data.total || busy}
            onPress={() => setPage((p) => p + 1)}
          />
        </View>
      ) : null}
    </ReviewLayout>
  );
}
