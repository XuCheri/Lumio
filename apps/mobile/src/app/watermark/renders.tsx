import { useEffect, useRef, useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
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
import { confirmDialog } from "@/lib/watermark/notify";
import { renderQueryKey, watermarkRenders } from "@/lib/watermark/renders";
import { saveRenderedImage } from "@/lib/watermark/image-file";
import {
  PhotoPermissionError,
  readRenderData,
  releaseBlob,
} from "@/lib/watermark/image-data";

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
    [message, setMessage] = useState(""),
    [showSettings, setShowSettings] = useState(false),
    [preview, setPreview] = useState<{
      uri: string;
      title: string;
      width: number;
      height: number;
    } | null>(null),
    [saveUrl, setSaveUrl] = useState<string | null>(null);
  const mounted = useRef(true),
    busyRef = useRef(false),
    attempts = useRef(new Map<string, string>()),
    cleanups = useRef(new Set<() => void>());
  useEffect(() => {
    mounted.current = true;
    const downloads = cleanups.current;
    return () => {
      mounted.current = false;
      for (const dispose of downloads) dispose();
      downloads.clear();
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
    kind: "retry" | "cancel" | "download" | "share" | "preview",
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setShowSettings(false);
    const epoch = authClient.getEpoch();
    try {
      if (kind === "download" || kind === "share" || kind === "preview") {
        const blob = await watermarkRenders.content(row.id);
        try {
          if (kind === "preview") {
            const image = await readRenderData(blob, row);
            assertWatermarkSession(epoch);
            if (mounted.current)
              setPreview({
                uri: `data:image/png;base64,${image.base64}`,
                title: row.title,
                width: row.width,
                height: row.height,
              });
            return;
          }
          const result = await saveRenderedImage(blob, {
            title: row.title,
            width: row.width,
            height: row.height,
            kind: kind === "share" ? "share" : "save",
            assertCurrent() {
              assertWatermarkSession(epoch);
              if (!mounted.current) throw new Error("页面已关闭");
            },
          });
          if (!mounted.current || authClient.getEpoch() !== epoch) {
            result.dispose?.();
            return;
          }
          if (result.dispose) cleanups.current.add(result.dispose);
          if (result.previewUrl) setSaveUrl(result.previewUrl);
          setMessage(result.message);
        } finally {
          releaseBlob(blob);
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
      if (mounted.current && authClient.getEpoch() === epoch) {
        setError(e instanceof Error ? e.message : "操作失败，请重试");
        setShowSettings(e instanceof PhotoPermissionError);
      }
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
      {showSettings ? (
        <ReviewAction
          label="打开系统设置"
          disabled={busy}
          onPress={() => {
            void Linking.openSettings().catch(() => {
              if (mounted.current)
                setError(
                  "无法打开系统设置，请手动在设置中找到光与水，允许添加照片",
                );
            });
          }}
        />
      ) : null}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={{ color: t.fg }}>
          {message}
        </Text>
      ) : null}
      {preview ? (
        <GlassCard style={{ padding: 16, gap: 12 }}>
          <Text style={{ color: t.fg }}>成品预览 · {preview.title}</Text>
          <Image
            source={{ uri: preview.uri }}
            accessibilityLabel={`「${preview.title}」成品预览`}
            style={{
              width: "100%",
              height: Math.min(420, (280 * preview.height) / preview.width),
            }}
            contentFit="contain"
          />
          <ReviewAction label="关闭成品预览" onPress={() => setPreview(null)} />
        </GlassCard>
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
          {row.sourceProduct ? (
            <Text style={{ color: t.fgMuted }}>
              商品固定版本：{row.sourceProduct.title} · 第{" "}
              {row.sourceProduct.version} 版（作者试运行）
            </Text>
          ) : null}
          {row.errorCode ? (
            <Text style={{ color: t.fgMuted }}>
              {renderErrorLabel[row.errorCode]}
              {row.status === "queued" ? "，稍后自动重试" : ""}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {row.status === "succeeded" ? (
              <ReviewAction
                label="查看成品"
                disabled={busy}
                accessibilityLabel={`查看「${row.title}」成品`}
                onPress={() => {
                  void action(row, "preview");
                }}
              />
            ) : null}
            {row.status === "succeeded" ? (
              <ReviewAction
                label={Platform.OS === "web" ? "下载成品" : "保存到相册"}
                accessibilityLabel={
                  Platform.OS === "web"
                    ? `下载「${row.title}」成品`
                    : `保存「${row.title}」到相册`
                }
                disabled={busy}
                onPress={() => {
                  void action(row, "download");
                }}
              />
            ) : null}
            {row.status === "succeeded" && Platform.OS !== "web" ? (
              <ReviewAction
                label="保存到文件／分享"
                accessibilityLabel={`保存「${row.title}」到文件或分享`}
                disabled={busy}
                onPress={() => {
                  void action(row, "share");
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
