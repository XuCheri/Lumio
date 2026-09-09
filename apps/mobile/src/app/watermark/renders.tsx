import { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  renderErrorLabel,
  renderStatusLabel,
  type WatermarkRenderSummary,
} from "@lumio/shared";
import { AccountRequired } from "@/components/account-required";
import { GlassCard } from "@/components/kit";
import {
  ReviewAction,
  ReviewLayout,
} from "@/components/watermark/review-layout";
import { SaveImageSheet } from "@/components/watermark/save-sheet";
import { useSession } from "@/store/session";
import { useTokens } from "@/theme/tokens";
import { authClient } from "@/lib/http";
import {
  assertWatermarkSession,
  watermarkRequestId,
} from "@/lib/watermark/cloud-drafts";
import { confirmDialog, isWeChat } from "@/lib/watermark/notify";
import { renderQueryKey, watermarkRenders } from "@/lib/watermark/renders";

export default function RenderScreen() {
  return (
    <AccountRequired>
      <RenderList />
    </AccountRequired>
  );
}
function RenderList() {
  const userId = useSession((s) => s.user!.id),
    t = useTokens();
  const [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saveUrl, setSaveUrl] = useState<string | null>(null);
  const mounted = useRef(true),
    busyRef = useRef(false),
    attempts = useRef(new Map<string, string>()),
    urls = useRef(new Set<string>());
  useEffect(() => {
    mounted.current = true;
    const downloads = urls.current;
    return () => {
      mounted.current = false;
      for (const url of downloads) URL.revokeObjectURL(url);
    };
  }, []);
  const query = useQuery({
    queryKey: [...renderQueryKey(userId), page],
    queryFn: () => watermarkRenders.list(page),
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.items.some(
        (row) => row.status === "queued" || row.status === "running",
      )
        ? 2500
        : false,
  });
  async function action(
    row: WatermarkRenderSummary,
    kind: "retry" | "cancel" | "download",
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const epoch = authClient.getEpoch();
    try {
      if (kind === "download") {
        const blob = await watermarkRenders.content(row.id);
        assertWatermarkSession(epoch);
        if (!mounted.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.add(url);
        if (isWeChat()) setSaveUrl(url);
        else {
          const a = document.createElement("a");
          a.href = url;
          a.download = `lumio-${row.title}.png`;
          a.click();
        }
      } else {
        if (kind === "cancel") {
          const ok = await confirmDialog(
            "取消出图",
            `取消「${row.title}」的这次出图？`,
            "确认取消",
          );
          assertWatermarkSession(epoch);
          if (!mounted.current || !ok) return;
        }
        const key = `${row.id}:${row.revision}:${kind}`,
          requestId = attempts.current.get(key) ?? watermarkRequestId();
        attempts.current.set(key, requestId);
        await watermarkRenders.change(row.id, kind, {
          requestId,
          revision: row.revision,
        });
        assertWatermarkSession(epoch);
        if (mounted.current) await query.refetch();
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
    <ReviewLayout title="我的云端出图">
      <Text style={{ color: t.fgMuted }}>
        提交后可以离开页面。这里保留出图状态和已完成的图片，只有你本人可以下载成品。
      </Text>
      <ReviewAction
        label="刷新出图记录"
        disabled={busy || query.isFetching}
        onPress={() => {
          setError("");
          void query.refetch();
        }}
      />
      {error || query.error ? (
        <Text accessibilityRole="alert" style={{ color: t.fg }}>
          {error || query.error?.message}
        </Text>
      ) : null}
      {query.isPending ? (
        <Text style={{ color: t.fg }}>正在读取出图记录…</Text>
      ) : !query.isError && !query.data?.items.length ? (
        <Text style={{ color: t.fgMuted }}>还没有出图任务</Text>
      ) : null}
      {query.data?.items.map((row) => (
        <GlassCard key={row.id} style={{ padding: 20, gap: 12 }}>
          <Text style={{ color: t.fg, fontSize: 18, fontWeight: "800" }}>
            {row.title}
          </Text>
          <Text style={{ color: t.fg }}>
            第 {row.draftRevision} 版 · {renderStatusLabel[row.status]} ·{" "}
            {row.width}×{row.height}
          </Text>
          {row.errorCode ? (
            <Text style={{ color: t.fgMuted }}>
              {renderErrorLabel[row.errorCode]}
              {row.status === "queued" ? "，稍后自动重试" : ""}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {row.status === "succeeded" ? (
              <ReviewAction
                label="下载成品"
                accessibilityLabel={`下载「${row.title}」成品`}
                disabled={busy || Platform.OS !== "web"}
                onPress={() => {
                  void action(row, "download");
                }}
              />
            ) : null}
            {row.status === "failed" ? (
              <ReviewAction
                label="重新出图"
                disabled={busy}
                onPress={() => {
                  void action(row, "retry");
                }}
              />
            ) : null}
            {row.status === "queued" || row.status === "running" ? (
              <ReviewAction
                label="取消出图"
                disabled={busy}
                onPress={() => {
                  void action(row, "cancel");
                }}
              />
            ) : null}
          </View>
          <Text style={{ color: t.fgMuted }}>
            {new Date(row.createdAt).toLocaleString("zh-CN")}
          </Text>
        </GlassCard>
      ))}
      {Platform.OS !== "web" ? (
        <Text style={{ color: t.fgMuted }}>成品下载目前可在网页版使用。</Text>
      ) : null}
      {query.data && query.data.total > 20 ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <ReviewAction
            label="上一页"
            disabled={busy || page <= 1}
            onPress={() => setPage((p) => p - 1)}
          />
          <Text style={{ color: t.fg }}>第 {page} 页</Text>
          <ReviewAction
            label="下一页"
            disabled={busy || page * 20 >= query.data.total}
            onPress={() => setPage((p) => p + 1)}
          />
        </View>
      ) : null}
      {saveUrl ? (
        <SaveImageSheet url={saveUrl} onClose={() => setSaveUrl(null)} />
      ) : null}
    </ReviewLayout>
  );
}
